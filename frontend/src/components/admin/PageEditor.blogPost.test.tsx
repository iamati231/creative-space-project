/**
 * A BLOG_POST page is one `blog-post` section. Its title, date, author and text are edited in the preview like those of any
 * section (#47); the excerpt, image and tags (#50) keep their inputs, as nothing on the page edits them. A save sends both in
 * that one section.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import PageEditor from './PageEditor';
import api from '../../services/api';
import { setTextAndBlur } from '../../sections/editingTestUtils';

jest.mock('../../services/api');
jest.mock('./AdminLayout', () => ({ children }: any) => <div>{children}</div>);
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));
jest.mock('react-router-dom', () => ({
  useParams: () => ({ id: '9' }),
  useNavigate: () => jest.fn(),
  unstable_usePrompt: () => {},
}));

const POST_CONTENT = {
  title: 'Erster Beitrag', excerpt: 'Kurz und knapp', content: 'Der ganze Text.',
  image: '/blog/post.jpg', date: '01.01.2026', author: 'A. Isik', tags: ['Design', 'Tipps'],
};

const POST = { id: 'post', type: 'blog-post', variant: 'default', visible: true, anchor: 'blog-post', content: POST_CONTENT };
const HERO = { id: 's1', type: 'hero', variant: 'default', visible: true, anchor: 'hero', content: { title: 'Hallo' } };

const page = (content: unknown[], type = 'BLOG_POST') => ({
  id: 9,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 9, slug: 'erster-beitrag', title: 'Erster Beitrag', home: false, type,
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null, content,
    translationsSnapshot: null,
  },
  published: null,
});

beforeEach(() => {
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: page([POST]) });
});

const load = async (content: unknown[], type?: string) => {
  (api.pageGet as jest.Mock).mockResolvedValue({ data: page(content, type) });
  render(<PageEditor />);
  await screen.findByRole('heading', { name: 'Inhalt' });
};

const preview = () => within(screen.getByRole('heading', { name: 'Inhalt' }).closest('section')!);

const savedContent = async () => {
  fireEvent.click(screen.getByText('Entwurf speichern'));
  await waitFor(() => expect(api.pageSaveDraft).toHaveBeenCalled());
  return (api.pageSaveDraft as jest.Mock).mock.calls[0][2].content;
};

test('loads the excerpt, image and tags into inputs and the rest into the editable preview', async () => {
  await load([POST]);

  expect(screen.getByDisplayValue('Kurz und knapp')).toBeInTheDocument();
  expect(screen.getByDisplayValue('/blog/post.jpg')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Design, Tipps')).toBeInTheDocument();
  expect(preview().getByRole('textbox', { name: 'Titel' })).toHaveTextContent('Erster Beitrag');
  expect(preview().getByRole('textbox', { name: 'Datum' })).toHaveTextContent('01.01.2026');
  expect(preview().getByRole('textbox', { name: 'Autor' })).toHaveTextContent('A. Isik');
  expect(preview().getByRole('textbox', { name: 'Beitragstext' })).toHaveTextContent('Der ganze Text.');
});

test('a draft save sends the inline edits and the inputs in the one blog-post section', async () => {
  await load([POST]);

  setTextAndBlur(preview().getByRole('textbox', { name: 'Autor' }), 'Jane Doe');
  fireEvent.change(screen.getByDisplayValue('Kurz und knapp'), { target: { value: 'Neuer Teaser' } });

  expect(await savedContent()).toEqual([{ ...POST, content: { ...POST_CONTENT, author: 'Jane Doe', excerpt: 'Neuer Teaser' } }]);
});

test('clearing the Tags input removes the stored tags', async () => {
  await load([POST]);

  fireEvent.change(screen.getByDisplayValue('Design, Tipps'), { target: { value: '' } });
  const [post] = await savedContent();

  expect(post.content).not.toHaveProperty('tags');
  expect(post.content.excerpt).toBe('Kurz und knapp');
});

test('the inputs edit the blog-post section wherever it stands in the list', async () => {
  await load([HERO, POST]);

  fireEvent.change(screen.getByDisplayValue('Kurz und knapp'), { target: { value: 'Neuer Teaser' } });

  expect(await savedContent()).toEqual([HERO, { ...POST, content: { ...POST_CONTENT, excerpt: 'Neuer Teaser' } }]);
});

test('a STANDARD page with a post section keeps its excerpt, image and tags when switched to Blog-Beitrag', async () => {
  await load([POST], 'STANDARD');

  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'BLOG_POST' } });

  expect(screen.getByDisplayValue('Design, Tipps')).toBeInTheDocument();
  expect(await savedContent()).toEqual([POST]);
});
