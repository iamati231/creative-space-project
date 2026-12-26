/**
 * The server holds no draft and no published revision for a page that was unpublished, or whose only draft was discarded
 * (`state: UNPUBLISHED, draft: null, published: null`). What such a page last held is its newest revision; the history comes
 * newest first.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import PageEditor from './PageEditor';
import api from '../../services/api';

jest.mock('../../services/api');
jest.mock('./AdminLayout', () => ({ children }: any) => <div>{children}</div>);
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));
jest.mock('react-router-dom', () => ({
  useParams: () => ({ id: '7' }),
  useNavigate: () => jest.fn(),
  unstable_usePrompt: () => {},
}));

const revision = (id: number, title: string) => ({
  id, pageId: 7, slug: title.toLowerCase(), title, home: false, type: 'STANDARD', navVisible: true, navOrder: 0,
  createdAt: '2026-01-01T00:00:00Z', seo: null, translationsSnapshot: { en: { title } },
  content: [{ id: 's1', type: 'hero', variant: 'default', visible: true, anchor: 'hero', content: { title: `Hallo ${title}` } }],
});
const OLD = revision(1, 'Kontakt');
const NEWER = revision(2, 'Entwurf');

const page = (state: string, draft: any = null, published: any = null) => ({
  id: 7, state, version: 1,
  draftRevisionId: draft?.id ?? null, publishedRevisionId: published?.id ?? null,
  draft, published,
});
const BARE = page('UNPUBLISHED');

const history = (...lists: unknown[][]) => lists.forEach(data => (api.pageRevisions as jest.Mock).mockResolvedValueOnce({ data }));

let confirm: jest.SpyInstance;
beforeEach(() => {
  jest.resetAllMocks();
  confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [OLD] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: page('DRAFT', OLD) });
  (api.pageUnpublish as jest.Mock).mockResolvedValue({ data: BARE });
  (api.pageDiscardDraft as jest.Mock).mockResolvedValue({ data: BARE });
});
afterEach(() => confirm.mockRestore());

const load = async (served: unknown) => {
  (api.pageGet as jest.Mock).mockResolvedValue({ data: served });
  render(<PageEditor />);
  await screen.findByRole('heading', { name: 'Inhalt' });
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const title = () => screen.getByPlaceholderText('Seitentitel');
const slug = () => screen.getByPlaceholderText('seiten-slug');
const preview = () => within(screen.getByRole('heading', { name: 'Inhalt' }).closest('section')!);
const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const save = async () => {
  click('Entwurf speichern');
  await screen.findByText('Entwurf gespeichert');
  return (api.pageSaveDraft as jest.Mock).mock.calls[0][2];
};

test('an unpublished page shows its last content, and a save keeps the translations', async () => {
  history([NEWER, OLD], [NEWER, OLD]);
  await load(BARE);

  await waitFor(() => expect(title()).toHaveValue('Entwurf'));
  expect(slug()).toHaveValue('entwurf');
  expect(preview().getByText('Hallo Entwurf')).toBeInTheDocument();
  expect(await save()).toMatchObject({
    title: 'Entwurf', slug: 'entwurf', content: NEWER.content, translationsSnapshot: NEWER.translationsSnapshot,
  });
});

test('a save right after unpublishing keeps the translations, and what was typed', async () => {
  await load(page('PUBLISHED', OLD, OLD));
  change(title(), 'Anders');

  click('Veröffentlichung zurückziehen');
  await screen.findByText('Veröffentlichung zurückgezogen');

  expect(title()).toHaveValue('Anders');
  expect(await save()).toMatchObject({ title: 'Anders', translationsSnapshot: OLD.translationsSnapshot });
});

test('discarding the only draft of a page empties the form', async () => {
  history([OLD], []);
  await load(page('DRAFT', OLD));

  click('Entwurf verwerfen');

  await waitFor(() => expect(title()).toHaveValue(''));
  expect(slug()).toHaveValue('');
  expect(preview().queryByText('Hallo Kontakt')).toBeNull();
  // Like a new page: the title makes the address again.
  change(title(), 'Neu');
  expect(slug()).toHaveValue('neu');
  expect(await save()).toMatchObject({ content: [], translationsSnapshot: null });
});

test('discarding the draft of an unpublished page brings back its last content, and the history without that draft', async () => {
  history([NEWER, OLD], [OLD]);
  await load(page('DRAFT', NEWER));

  click('Entwurf verwerfen');

  await waitFor(() => expect(title()).toHaveValue('Kontakt'));
  click('Anzeigen');
  expect(screen.getAllByRole('button', { name: 'Wiederherstellen' })).toHaveLength(1);
  expect(await save()).toMatchObject({ content: OLD.content, translationsSnapshot: OLD.translationsSnapshot });
});

test('nothing can be saved while the history is still being read after a discard', async () => {
  history([OLD]);
  (api.pageRevisions as jest.Mock).mockReturnValue(new Promise(() => {}));
  await load(page('DRAFT', OLD));

  click('Entwurf verwerfen');

  expect(await screen.findByText('Laden…')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Entwurf speichern' })).toBeNull();
});

test('a history that cannot be loaded leaves the form as it is and says so', async () => {
  history([OLD]);
  (api.pageRevisions as jest.Mock).mockRejectedValue(new Error('offline'));
  await load(page('DRAFT', OLD));

  click('Entwurf verwerfen');

  expect(await screen.findByRole('alert')).toHaveTextContent('Seite konnte nicht geladen werden.');
  expect(title()).toHaveValue('Kontakt');
});
