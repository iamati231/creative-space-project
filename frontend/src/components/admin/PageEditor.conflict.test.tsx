/**
 * "Meine Version erzwingen" does what was asked, at the version the server has now (#130). Publishing and unpublishing write
 * the form first, so the server holds what the editor shows. A 409 at the version that was sent is no edit conflict: it is
 * a rule of the server (address taken, nothing to publish), and its reason is shown.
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

const revision = (title: string) => ({
  id: 1, pageId: 7, slug: 'kontakt', title, home: false, type: 'STANDARD',
  navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null, content: [], translationsSnapshot: null,
});
// Published with a draft on top: all three actions are offered.
const page = (version: number) => ({
  id: 7, state: 'PUBLISHED_WITH_DRAFT', version, draftRevisionId: 2, publishedRevisionId: 1,
  draft: revision('Kontakt'), published: revision('Kontakt'),
});
const refusal = (version: number, message = 'Die Seite wurde zwischenzeitlich geändert.') =>
  Object.assign(new Error(message), { status: 409, payload: { data: page(version) } });

const save = api.pageSaveDraft as jest.Mock;
const publish = api.pagePublish as jest.Mock;
const unpublish = api.pageUnpublish as jest.Mock;
const discard = api.pageDiscardDraft as jest.Mock;

let confirm: jest.SpyInstance;
beforeEach(() => {
  jest.resetAllMocks();
  confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  (api.pageGet as jest.Mock).mockResolvedValue({ data: page(1) });
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [] });
});
afterEach(() => confirm.mockRestore());

const load = async () => {
  render(<PageEditor />);
  await screen.findByRole('heading', { name: 'Inhalt' });
};
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const force = async () => fireEvent.click(await screen.findByRole('button', { name: 'Meine Version erzwingen' }));
const sentVersions = () => save.mock.calls.map(c => c[2].expectedVersion);

test.each<[string, jest.Mock]>([
  ['Veröffentlichen', publish],
  ['Veröffentlichung zurückziehen', unpublish],
])('"%s", forced, saves the form over the other draft and then does it', async (button, action) => {
  action.mockRejectedValueOnce(refusal(5)).mockResolvedValue({ data: page(7) });
  save.mockResolvedValue({ data: page(6) });
  await load();

  click(button);
  await force();

  await waitFor(() => expect(action).toHaveBeenNthCalledWith(2, 'test-token', 7, 6));
  expect(sentVersions()).toEqual([5]);
});

test('"Entwurf verwerfen", forced, asks again and discards: nothing is saved', async () => {
  discard.mockRejectedValueOnce(refusal(5)).mockResolvedValue({ data: page(6) });
  await load();

  click('Entwurf verwerfen');
  await force();

  await waitFor(() => expect(discard).toHaveBeenNthCalledWith(2, 'test-token', 7, 5));
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(save).not.toHaveBeenCalled();
});

test('a forced save only saves', async () => {
  save.mockRejectedValueOnce(refusal(5)).mockResolvedValue({ data: page(6) });
  await load();

  click('Entwurf speichern');
  await force();

  await screen.findByText('Entwurf gespeichert');
  expect(sentVersions()).toEqual([1, 5]);
  expect(publish).not.toHaveBeenCalled();
  expect(unpublish).not.toHaveBeenCalled();
});

test('a second conflict in the forced save still ends in publishing', async () => {
  publish.mockRejectedValueOnce(refusal(5)).mockResolvedValue({ data: page(10) });
  save.mockRejectedValueOnce(refusal(8)).mockResolvedValue({ data: page(9) });
  await load();

  click('Veröffentlichen');
  await force();
  await screen.findByText('Version: 8');
  await force();

  await waitFor(() => expect(publish).toHaveBeenNthCalledWith(2, 'test-token', 7, 9));
  expect(sentVersions()).toEqual([5, 8]);
});

test.each<[string, jest.Mock]>([
  ['Veröffentlichen', publish],
  ['Veröffentlichung zurückziehen', unpublish],
])('"%s", forced, does nothing when the form cannot be saved', async (button, action) => {
  action.mockRejectedValueOnce(refusal(5));
  save.mockRejectedValue(Object.assign(new Error('Titel fehlt'), { status: 400 }));
  await load();

  click(button);
  await force();

  expect(await screen.findByRole('alert')).toHaveTextContent('Titel fehlt');
  expect(action).toHaveBeenCalledTimes(1);
});

test('a refusal at the version sent shows its reason, not the conflict dialog', async () => {
  publish.mockRejectedValue(refusal(1, 'Der Slug ist bereits vergeben.'));
  await load();

  click('Veröffentlichen');

  expect(await screen.findByRole('alert')).toHaveTextContent('Der Slug ist bereits vergeben.');
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

test('a forced publish refused at the version it sent shows the reason, not the dialog again', async () => {
  publish.mockRejectedValueOnce(refusal(5)).mockRejectedValue(refusal(6, 'Der Slug ist bereits vergeben.'));
  save.mockResolvedValue({ data: page(6) });
  await load();

  click('Veröffentlichen');
  await force();

  expect(await screen.findByRole('alert')).toHaveTextContent('Der Slug ist bereits vergeben.');
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
