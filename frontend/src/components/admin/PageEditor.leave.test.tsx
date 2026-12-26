/**
 * Leaving the editor with unsaved changes asks first (#124): the links, the back button, logout, reload and close. With the real
 * router, layout and login: each of these ways out can lose the form on its own.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, Route, RouterProvider, Routes } from 'react-router-dom';
import PageEditor from './PageEditor';
import ProtectedRoute from './ProtectedRoute';
import { AuthProvider } from '../../context/AuthContext';
import api from '../../services/api';

jest.mock('../../services/api');
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'de' } }) }));

const HERO = { id: 's1', type: 'hero', variant: 'default', visible: true, anchor: 'hero', content: { title: 'Willkommen' } };
const page = (title = 'Kontakt') => ({
  id: 7,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 7, slug: 'kontakt', title, home: false, type: 'STANDARD',
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null, content: [HERO], translationsSnapshot: null,
  },
  published: null,
});

const LEAVE = 'Es gibt ungespeicherte Änderungen. Seite trotzdem verlassen?';
let confirm: jest.SpyInstance;
let router: ReturnType<typeof createMemoryRouter>;

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.setItem('admin_token', 'test-token');
  confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  (api.pageGet as jest.Mock).mockResolvedValue({ data: page() });
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: page('Neu') });
  (api.pageCreate as jest.Mock).mockResolvedValue({ data: page() });
});
afterEach(() => {
  confirm.mockRestore();
  localStorage.clear();
});

const open = async (path = '/admin/pages/7') => {
  router = createMemoryRouter([{
    path: '*',
    element: (
      <Routes>
        <Route path="/admin/login" element={<p>Anmeldung</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/admin/pages" element={<p>Liste</p>} />
          <Route path="/admin/dashboard" element={<p>Übersicht</p>} />
          <Route path="/admin/pages/:id" element={<PageEditor />} />
        </Route>
      </Routes>
    ),
  }], { initialEntries: ['/admin/pages', path], initialIndex: 1 });
  render(<AuthProvider><RouterProvider router={router} /></AuthProvider>);
  await screen.findByRole('heading', { name: 'Metadaten' });
};

const at = () => router.state.location.pathname;
const titleInput = () => screen.getByPlaceholderText('Seitentitel');
const type = (value: string) => fireEvent.change(titleInput(), { target: { value } });
const allPages = () => fireEvent.click(screen.getByRole('button', { name: 'Alle Seiten' }));
const logout = () => fireEvent.click(screen.getByTestId('admin-logout-btn'));
const asked = (times: number) => waitFor(() => expect(confirm).toHaveBeenCalledTimes(times));
/** Reload or close: whether the browser would ask. */
const unload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

test('a page as loaded is left without a question', async () => {
  await open();
  expect(unload()).toBe(false);

  allPages();

  await screen.findByText('Liste');
  expect(confirm).not.toHaveBeenCalled();
});

test('"Alle Seiten" asks: cancel stays with the form as it was, OK leaves', async () => {
  await open();
  type('Kontakt und mehr');

  allPages();
  await asked(1);
  expect(confirm).toHaveBeenLastCalledWith(LEAVE);
  expect(at()).toBe('/admin/pages/7');
  expect(titleInput()).toHaveValue('Kontakt und mehr');

  confirm.mockReturnValue(true);
  allPages();
  await screen.findByText('Liste');
  expect(confirm).toHaveBeenCalledTimes(2);
});

test('a link of the sidebar and the back button ask too', async () => {
  await open();
  type('Kontakt und mehr');

  fireEvent.click(screen.getByTestId('admin-nav-dashboard'));
  await asked(1);
  expect(at()).toBe('/admin/pages/7');

  await act(() => router.navigate(-1));
  await asked(2);
  expect(at()).toBe('/admin/pages/7');
  expect(titleInput()).toHaveValue('Kontakt und mehr');
});

test('logout asks before the login is thrown away, and only once', async () => {
  await open();
  type('Kontakt und mehr');

  logout();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('admin_token')).toBe('test-token');
  expect(titleInput()).toHaveValue('Kontakt und mehr');

  confirm.mockReturnValue(true);
  logout();
  await screen.findByText('Anmeldung');
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem('admin_token')).toBeNull();
});

test('reload and close ask while something is unsaved', async () => {
  await open();

  type('Kontakt und mehr');

  expect(unload()).toBe(true);
  expect(confirm).not.toHaveBeenCalled(); // the browser asks in its own words
});

// An inline text reaches the form when its field is left; reload, close and the back button leave the page without that.
test('a text still being typed in the preview counts, and stops counting once it is as before', async () => {
  await open();
  const field = screen.getAllByRole('textbox', { name: 'Titel' }).find(box => box.hasAttribute('data-editable'))!;
  field.focus();

  field.textContent = 'Hallo';
  fireEvent.input(field);
  expect(unload()).toBe(true);
  await act(() => router.navigate(-1));
  await asked(1);
  expect(at()).toBe('/admin/pages/7');

  field.textContent = 'Willkommen';
  fireEvent.input(field);
  expect(unload()).toBe(false);
});

test('after saving there is nothing left to ask about', async () => {
  await open();
  type('Neu');
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf speichern' }));
  await screen.findByText('Entwurf gespeichert');

  expect(unload()).toBe(false);
  allPages();
  await screen.findByText('Liste');
  expect(confirm).not.toHaveBeenCalled();
});

// Restoring stays on the page but overwrites the form (#142): its question says so when something would be lost.
test('restoring a revision says that unsaved changes are discarded, and only when there are some', async () => {
  const QUESTION = 'Diese Revision als Entwurf wiederherstellen?';
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [{ ...page('Alt').draft, id: 3 }] });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
  const restore = () => fireEvent.click(screen.getByRole('button', { name: 'Wiederherstellen' }));

  restore();
  expect(confirm).toHaveBeenLastCalledWith(QUESTION);

  type('Kontakt und mehr');
  restore();
  expect(confirm).toHaveBeenLastCalledWith(`${QUESTION} Die ungespeicherten Änderungen werden dabei verworfen.`);
  expect(api.pageRestore).not.toHaveBeenCalled();
  expect(titleInput()).toHaveValue('Kontakt und mehr');
});

test('a new page has nothing to lose while empty, and saving it moves to its address without a question', async () => {
  await open('/admin/pages/new');
  expect(unload()).toBe(false);

  type('Kontakt '); // the server answers without the blank: the form and the answer differ at the moment of the redirect
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf speichern' }));

  await waitFor(() => expect(at()).toBe('/admin/pages/7'));
  expect(confirm).not.toHaveBeenCalled();
});

test('a new page asks once something is typed, also when creating it failed', async () => {
  (api.pageCreate as jest.Mock).mockRejectedValue(new Error('Slug bereits vergeben'));
  await open('/admin/pages/new');
  type('Kontakt');
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf speichern' }));
  await screen.findByRole('alert');

  allPages();

  await asked(1);
  expect(at()).toBe('/admin/pages/new');
});
