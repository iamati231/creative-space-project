/**
 * A draft save must send the existing content/translationsSnapshot back unchanged. Before this fix,
 * `draft()` always sent `content: null` (or undefined) and `translationsSnapshot: null` - PageEditor had
 * no UI for either then (it has one for content since #47), so every "Entwurf speichern" silently wiped out
 * the page's sections. Same bug class as PageEditor.seo.test.tsx, never fixed here.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

const CONTENT = [{ id: 's1', type: 'hero', variant: 'default', visible: true, anchor: '', content: {} }];
const TRANSLATIONS = { 's1.content.title': { en: 'Hello' } };

const PAGE = {
  id: 7,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 7, slug: 'kontakt', title: 'Kontakt', home: false, type: 'STANDARD',
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z',
    seo: null, content: CONTENT, translationsSnapshot: TRANSLATIONS,
  },
  published: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  (api.pageGet as jest.Mock).mockResolvedValue({ data: PAGE });
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: PAGE });
});

test('a draft save sends the existing content and translations back, not null', async () => {
  render(<PageEditor />);
  await waitFor(() => expect(screen.getByDisplayValue('Kontakt')).toBeInTheDocument());

  fireEvent.click(screen.getByText('Entwurf speichern'));

  await waitFor(() => expect(api.pageSaveDraft).toHaveBeenCalled());
  const [, , body]: any[] = (api.pageSaveDraft as jest.Mock).mock.calls[0];
  expect(body.content).toEqual(CONTENT);
  expect(body.translationsSnapshot).toEqual(TRANSLATIONS);
});
