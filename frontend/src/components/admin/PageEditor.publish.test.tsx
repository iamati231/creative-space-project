/**
 * "Veröffentlichen" publishes the saved draft. With changes that are not saved it calls nothing and says so (#47; saving stays
 * manual, spec §1.3). A page just loaded, saved, created, restored or discarded has none.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import PageEditor from './PageEditor';
import api from '../../services/api';
import { setTextAndBlur } from '../../sections/editingTestUtils';

let mockId = '7';
jest.mock('../../services/api');
jest.mock('./AdminLayout', () => ({ children }: any) => <div>{children}</div>);
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));
jest.mock('react-router-dom', () => ({
  useParams: () => ({ id: mockId }),
  useNavigate: () => jest.fn(),
  unstable_usePrompt: () => {},
}));

const UNSAVED = 'Bitte zuerst den Entwurf speichern: Es gibt ungespeicherte Änderungen.';
const HERO = { id: 's1', type: 'hero', variant: 'default', visible: true, anchor: 'hero', content: { title: 'Hallo' } };
// The tags have spaces around them, which a save takes away: that alone is no change.
const POST = {
  id: 'post', type: 'blog-post', variant: 'default', visible: true, anchor: 'blog-post',
  content: { title: 'Beitrag', content: 'Text', date: '', author: '', excerpt: 'Kurz', image: '', tags: [' Design ', 'Tipps'] },
};
const REVISION = { id: 3, pageId: 7, slug: 'alt', title: 'Alt', createdAt: '2025-01-01T00:00:00Z' };

const page = (content: unknown[] = [HERO], type = 'STANDARD') => ({
  id: 7,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 7, slug: 'kontakt', title: 'Kontakt', home: false, type,
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null, content, translationsSnapshot: null,
  },
  published: null,
});

let confirm: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockId = '7';
  confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [REVISION] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: page() });
  (api.pagePublish as jest.Mock).mockResolvedValue({ data: page() });
});
afterEach(() => confirm.mockRestore());

const load = async (content?: unknown[], type?: string) => {
  (api.pageGet as jest.Mock).mockResolvedValue({ data: page(content, type) });
  render(<PageEditor />);
  await screen.findByRole('heading', { name: 'Inhalt' });
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const publish = () => click('Veröffentlichen');
const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const preview = () => within(screen.getByRole('heading', { name: 'Inhalt' }).closest('section')!);

/** Nothing was sent, and the reason stays in the error line. */
const refused = () => {
  expect(screen.getByRole('alert')).toHaveClass('pe-error');
  expect(screen.getByRole('alert')).toHaveTextContent(UNSAVED);
  expect(api.pagePublish).not.toHaveBeenCalled();
  expect(api.pageSaveDraft).not.toHaveBeenCalled();
};

const published = async () => {
  await waitFor(() => expect(api.pagePublish).toHaveBeenCalledWith('test-token', 7, 1));
  expect(screen.queryByRole('alert')).toBeNull();
};

test.each<[string, unknown[], string]>([
  ['a STANDARD page', [HERO], 'STANDARD'],
  ['a BLOG_POST page with tags that a save trims', [POST], 'BLOG_POST'],
  ['a BLOG_POST page that has no post section yet', [], 'BLOG_POST'],
])('%s, just loaded, is published', async (_, content, type) => {
  await load(content, type);

  publish();

  await published();
});

test.each<[string, () => void]>([
  ['the title', () => change(screen.getByDisplayValue('Kontakt'), 'Anders')],
  ['the address', () => change(screen.getByDisplayValue('kontakt'), 'anders')],
  ['the home page', () => fireEvent.click(screen.getByLabelText('Startseite'))],
  ['the navigation', () => fireEvent.click(screen.getByLabelText('In Navigation sichtbar'))],
  ['the order in the navigation', () => change(screen.getByLabelText('Nav-Reihenfolge'), '3')],
  ['the type', () => change(screen.getByRole('combobox', { name: 'Typ' }), 'BLOG_INDEX')],
  ['the SEO', () => change(screen.getByLabelText('Meta-Beschreibung'), 'Neu')],
  ['the text of a section', () => setTextAndBlur(preview().getByText('Hallo'), 'Neu')],
])('a change of %s is not published until it is saved', async (_, edit) => {
  await load();

  edit();
  publish();

  refused();
});

test.each<[string, string, string]>([
  ['the excerpt', 'Kurz', 'Länger'],
  ['the image', '', '/neu.jpg'],
  ['the tags', ' Design , Tipps', 'Neu'],
])('a change of %s of a blog post is not published until it is saved', async (name, before, after) => {
  await load([POST], 'BLOG_POST');
  const label = name === 'the excerpt' ? 'Auszug' : name === 'the image' ? 'Bild (URL)' : 'Tags';
  expect(screen.getByLabelText(label)).toHaveValue(before);

  change(screen.getByLabelText(label), after);
  publish();

  refused();
});

test('once the draft is saved, it is published', async () => {
  await load();
  change(screen.getByDisplayValue('Kontakt'), 'Anders');
  publish();
  expect(screen.getByRole('alert')).toHaveTextContent(UNSAVED);

  click('Entwurf speichern');
  await screen.findByText('Entwurf gespeichert');
  publish();

  await published();
});

// A screen reader says what is put into a status line that is there already, and an alert when it appears (#128).
test('"saved" is put into a status line that is there before it', async () => {
  await load();
  const status = document.querySelector('.pe-notices [role="status"]')!;
  expect(status).toBeEmptyDOMElement();

  click('Entwurf speichern');

  await waitFor(() => expect(status).toHaveTextContent('Entwurf gespeichert'));
});

test('refused a second time, the reason is a new alert, so it is said again', async () => {
  await load();
  change(screen.getByDisplayValue('Kontakt'), 'Anders');
  publish();
  const first = screen.getByRole('alert');

  publish();

  expect(screen.getByRole('alert')).not.toBe(first);
  refused();
});

test('a change made while a save is under way is still unsaved after it', async () => {
  await load();
  let finish!: (value: unknown) => void;
  (api.pageSaveDraft as jest.Mock).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  click('Entwurf speichern');

  change(screen.getByDisplayValue('Kontakt'), 'Später');
  await act(async () => finish({ data: page() }));
  publish();

  expect(screen.getByRole('alert')).toHaveTextContent(UNSAVED);
  expect(api.pagePublish).not.toHaveBeenCalled();
});

test('a page just created is published', async () => {
  mockId = 'new';
  (api.pageCreate as jest.Mock).mockResolvedValue({ data: page() });
  render(<PageEditor />);
  change(screen.getByPlaceholderText('Seitentitel'), 'Kontakt');

  click('Entwurf speichern');
  await screen.findByText('Seite erstellt');
  publish();

  await published();
});

test('a restored revision is published: the form holds what the server holds', async () => {
  await load();
  change(screen.getByDisplayValue('Kontakt'), 'Anders');
  (api.pageRestore as jest.Mock).mockResolvedValue({ data: page() });

  click('Anzeigen');
  click('Wiederherstellen');
  await screen.findByText('Revision wiederhergestellt');
  publish();

  await published();
});

test('after "Entwurf verwerfen" nothing is unsaved', async () => {
  await load();
  change(screen.getByDisplayValue('Kontakt'), 'Anders');
  (api.pageDiscardDraft as jest.Mock).mockResolvedValue({ data: page() });

  click('Entwurf verwerfen');
  await screen.findByText('Entwurf verworfen');
  publish();

  await published();
});
