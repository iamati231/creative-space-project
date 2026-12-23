/**
 * The first section-content editing UI the new CMS has: the six blog-post fields plus tags (#50). Loads
 * the one `blog-post` section a BLOG_POST page's content is into the form, and saves it back in that shape.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PageEditor from './PageEditor';
import api from '../../services/api';

jest.mock('../../services/api');
jest.mock('./AdminLayout', () => ({ children }: any) => <div>{children}</div>);
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));
jest.mock('react-router-dom', () => ({
  useParams: () => ({ id: '9' }),
  useNavigate: () => jest.fn(),
}));

const POST_CONTENT = {
  title: 'Erster Beitrag', excerpt: 'Kurz und knapp', content: 'Der ganze Text.',
  image: '/blog/post.jpg', date: '01.01.2026', author: 'A. Isik', tags: ['Design', 'Tipps'],
};

const PAGE = {
  id: 9,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 9, slug: 'erster-beitrag', title: 'Erster Beitrag', home: false, type: 'BLOG_POST',
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null,
    content: [{ id: 'post', type: 'blog-post', variant: 'default', visible: true, anchor: 'blog-post', content: POST_CONTENT }],
    translationsSnapshot: null,
  },
  published: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  (api.pageGet as jest.Mock).mockResolvedValue({ data: PAGE });
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: PAGE });
});

test('loads the blog-post section content into the form', async () => {
  render(<PageEditor />);
  await waitFor(() => expect(screen.getByDisplayValue('Kurz und knapp')).toBeInTheDocument());

  expect(screen.getByDisplayValue('Der ganze Text.')).toBeInTheDocument();
  expect(screen.getByDisplayValue('/blog/post.jpg')).toBeInTheDocument();
  expect(screen.getByDisplayValue('01.01.2026')).toBeInTheDocument();
  expect(screen.getByDisplayValue('A. Isik')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Design, Tipps')).toBeInTheDocument();
});

test('a draft save sends the edited fields as the one blog-post section', async () => {
  render(<PageEditor />);
  await waitFor(() => expect(screen.getByDisplayValue('Kurz und knapp')).toBeInTheDocument());

  fireEvent.change(screen.getByDisplayValue('A. Isik'), { target: { value: 'Jane Doe' } });
  fireEvent.click(screen.getByText('Entwurf speichern'));

  await waitFor(() => expect(api.pageSaveDraft).toHaveBeenCalled());
  const [, , body]: any[] = (api.pageSaveDraft as jest.Mock).mock.calls[0];
  expect(body.content).toEqual([{
    id: 'post', type: 'blog-post', variant: 'default', visible: true, anchor: 'blog-post',
    content: { ...POST_CONTENT, author: 'Jane Doe' },
  }]);
});
