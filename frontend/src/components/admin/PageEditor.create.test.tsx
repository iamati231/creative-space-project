/**
 * Saving a new page creates it and moves the editor to the page's own address, which loads it. What the form holds then, typed
 * after the save included, stays. With the real router: the address has to change for the load to run.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { createMemoryRouter, Route, RouterProvider, Routes, Link } from 'react-router-dom';
import PageEditor from './PageEditor';
import api from '../../services/api';

jest.mock('../../services/api');
jest.mock('./AdminLayout', () => ({ children }: any) => <div>{children}</div>);
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));

const page = (id: number, title: string) => ({
  id,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: id, slug: title.toLowerCase(), title, home: false, type: 'STANDARD',
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null, content: [], translationsSnapshot: null,
  },
  published: null,
});
const revision = (title: string) => ({ id: 1, pageId: 7, slug: title.toLowerCase(), title, createdAt: '2026-01-01T00:00:00Z' });

// A data router, as in App: the editor asks before it is left, which needs one.
const open = (path: string) => {
  const router = createMemoryRouter([{
    path: '*',
    element: (
      <>
        <Link to="/admin/pages/3">Seite 3</Link>
        <Link to="/admin/pages/7">Seite 7</Link>
        <Routes>
          <Route path="/admin/pages/:id" element={<PageEditor />} />
        </Routes>
      </>
    ),
  }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
};

const titleInput = () => screen.getByPlaceholderText('Seitentitel');
const create = async (title: string) => {
  fireEvent.change(titleInput(), { target: { value: title } });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf speichern' }));
  // The new address has loaded its revision list.
  await waitFor(() => expect(api.pageRevisions).toHaveBeenCalledWith('test-token', 7));
};

beforeEach(() => {
  jest.clearAllMocks();
  (api.pageCreate as jest.Mock).mockResolvedValue({ data: page(7, 'Kontakt') });
  (api.pageGet as jest.Mock).mockImplementation((_: string, id: number) => Promise.resolve({ data: page(id, id === 3 ? 'Drei' : 'Kontakt') }));
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [revision('Kontakt')] });
});

test('what is typed after a page is created is not replaced when its address loads', async () => {
  let loadRevisions!: (value: unknown) => void;
  (api.pageRevisions as jest.Mock).mockReturnValue(new Promise(resolve => { loadRevisions = resolve; }));
  open('/admin/pages/new');
  await create('Kontakt');

  fireEvent.change(titleInput(), { target: { value: 'Kontakt und mehr' } });
  await act(async () => loadRevisions({ data: [revision('Kontakt')] }));

  expect(titleInput()).toHaveValue('Kontakt und mehr');
  fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
  expect(screen.getByText('/kontakt')).toBeInTheDocument();
});

// The editor keeps its state from one page address to the next.
test('a page opened by its address fills the form, the one created before included', async () => {
  open('/admin/pages/new');
  await create('Kontakt');

  fireEvent.click(screen.getByRole('link', { name: 'Seite 3' }));
  await waitFor(() => expect(titleInput()).toHaveValue('Drei'));
  fireEvent.click(screen.getByRole('link', { name: 'Seite 7' }));

  await waitFor(() => expect(titleInput()).toHaveValue('Kontakt'));
});
