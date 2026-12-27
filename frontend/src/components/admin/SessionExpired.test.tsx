/**
 * A login that has run out is renewed in a dialog over the screen (#141): a redirect to the login page threw away what was not
 * saved. With the real API module, login, route guard and page editor; only the network is faked.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Route, RouterProvider, Routes } from 'react-router-dom';
import PageEditor from './PageEditor';
import ProtectedRoute from './ProtectedRoute';
import { AuthProvider } from '../../context/AuthContext';
import api from '../../services/api';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'de' } }) }));

const HERO = { id: 's1', type: 'hero', variant: 'default', visible: true, anchor: 'hero', content: { title: 'Willkommen' } };
const page = () => ({
  id: 7,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 7, slug: 'kontakt', title: 'Kontakt', home: false, type: 'STANDARD',
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null, content: [HERO], translationsSnapshot: null,
  },
  published: null,
});

const respond = (status: number, body?: unknown) => Promise.resolve({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  // The server's 401 for a missing login has no body.
  json: () => (body === undefined ? Promise.reject(new SyntaxError('Unexpected end of JSON input')) : Promise.resolve(body)),
});

/** The server accepts one token at a time; logging in makes it "new". */
let accepted: string;
const server = (url: string, options?: any) => {
  if (url === '/api/auth/login') {
    if (JSON.parse(options.body).password !== 'geheim') return respond(401, { message: 'Invalid username or password' });
    accepted = 'new';
    return respond(200, { success: true, data: { token: 'new' } });
  }
  if (options?.headers?.Authorization !== `Bearer ${accepted}`) return respond(401);
  return respond(200, { success: true, data: url.endsWith('/revisions') ? [] : page() });
};

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
});
beforeEach(() => {
  (api as any).setRenewedToken?.(null);
  localStorage.setItem('admin_token', 'old');
  accepted = 'old';
  global.fetch = jest.fn(server) as any;
});
afterEach(() => localStorage.clear());

let router: ReturnType<typeof createMemoryRouter>;
const open = () => {
  router = createMemoryRouter([{
    path: '*',
    element: (
      <Routes>
        <Route path="/admin/login" element={<p>Anmeldeseite</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/admin/pages/:id" element={<PageEditor />} />
        </Route>
      </Routes>
    ),
  }], { initialEntries: ['/admin/pages/7'] });
  render(<AuthProvider><RouterProvider router={router} /></AuthProvider>);
};

const titleInput = () => screen.getByPlaceholderText('Seitentitel');
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Entwurf speichern' }));
const dialog = () => screen.findByRole('dialog', { name: 'Anmeldung abgelaufen' });
const logIn = async (password = 'geheim') => {
  const box = await dialog();
  fireEvent.change(within(box).getByLabelText('Benutzername'), { target: { value: 'admin' } });
  fireEvent.change(within(box).getByLabelText('Passwort'), { target: { value: password } });
  fireEvent.click(within(box).getByRole('button', { name: 'Anmelden' }));
};
const sent = (path: string) => (global.fetch as jest.Mock).mock.calls.filter(([url]) => url === path);
const tokenOf = (call: any[]) => call[1].headers.Authorization;

test('a save refused with 401 asks for the login over the editor and then runs: nothing typed is lost', async () => {
  open();
  await screen.findByRole('heading', { name: 'Metadaten' });
  fireEvent.change(titleInput(), { target: { value: 'Kontakt und mehr' } });

  accepted = 'none'; // the login runs out
  save();

  await dialog();
  expect(router.state.location.pathname).toBe('/admin/pages/7');
  expect(titleInput()).toHaveValue('Kontakt und mehr');

  await logIn();
  await screen.findByText('Entwurf gespeichert');

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(titleInput()).toHaveValue('Kontakt und mehr');
  expect(localStorage.getItem('admin_token')).toBe('new');
  const saves = sent('/api/admin/pages/7/draft');
  expect(saves.map(tokenOf)).toEqual(['Bearer old', 'Bearer new']);
  expect(saves[1][1].body).toBe(saves[0][1].body);
  expect(sent('/api/admin/pages/7')).toHaveLength(1); // not loaded again: that would overwrite the form

  // The screen still holds the token it was opened with; what it sends from now on carries the new one.
  save();
  await waitFor(() => expect(sent('/api/admin/pages/7/draft')).toHaveLength(3));
  expect(tokenOf(sent('/api/admin/pages/7/draft')[2])).toBe('Bearer new');
  expect(screen.queryByRole('dialog')).toBeNull();
});

// The page and its revisions are loaded at once: one dialog for both. A wrong password stays in it.
test('a load with a login that has run out asks once, and the editor opens after it', async () => {
  accepted = 'none';
  open();

  await logIn('falsch');
  await screen.findByText('Invalid username or password');
  // The fields were disabled meanwhile, which drops the focus in a browser: it goes back to the password.
  await waitFor(() => expect(screen.getByLabelText('Passwort')).toHaveFocus());
  await logIn();

  await screen.findByRole('heading', { name: 'Metadaten' });
  expect(titleInput()).toHaveValue('Kontakt');
  expect(sent('/api/admin/pages/7').map(tokenOf)).toEqual(['Bearer old', 'Bearer new']);
});

test('"Abmelden" in the dialog ends the session and goes to the login page', async () => {
  accepted = 'none';
  open();

  fireEvent.click(within(await dialog()).getByRole('button', { name: 'Abmelden' }));

  await screen.findByText('Anmeldeseite');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(localStorage.getItem('admin_token')).toBeNull();
});
