/**
 * #43: the SEO fields must survive a draft save. Before this fix, `draft()` always sent `seo: null`,
 * so every "Entwurf speichern" silently wiped out the page's SEO fields (including ones set by someone
 * else, or in a previous session) regardless of what - if anything - the editor showed.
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

const PAGE = {
  id: 7,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 7, slug: 'kontakt', title: 'Kontakt', home: false, type: 'STANDARD',
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z',
    seo: { description: 'Bestehende Beschreibung.', robotsIndex: false },
  },
  published: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  (api.pageGet as jest.Mock).mockResolvedValue({ data: PAGE });
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: PAGE });
});

test('loads existing SEO fields into the form', async () => {
  render(<PageEditor />);
  await waitFor(() => expect(screen.getByDisplayValue('Bestehende Beschreibung.')).toBeInTheDocument());
  expect(screen.getByLabelText('Von Suchmaschinen indexieren lassen')).not.toBeChecked();
});

test('a draft save sends the edited SEO fields, not null', async () => {
  render(<PageEditor />);
  await waitFor(() => expect(screen.getByDisplayValue('Bestehende Beschreibung.')).toBeInTheDocument());

  fireEvent.change(screen.getByLabelText('Meta-Beschreibung'), { target: { value: 'Neue Beschreibung.' } });
  fireEvent.click(screen.getByText('Entwurf speichern'));

  await waitFor(() => expect(api.pageSaveDraft).toHaveBeenCalled());
  const [, , body]: any[] = (api.pageSaveDraft as jest.Mock).mock.calls[0];
  expect(body.seo).not.toBeNull();
  expect(body.seo.description).toBe('Neue Beschreibung.');
  expect(body.seo.robotsIndex).toBe(false);
});
