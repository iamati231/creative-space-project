import { act, renderHook, waitFor } from '@testing-library/react';
import { usePage } from './usePage';
import api from '../services/api';

jest.mock('../services/api', () => ({ __esModule: true, default: { fetchPage: jest.fn() } }));

const fetchPage = api.fetchPage as jest.Mock;
const VIEW = { slug: 'home', title: 'Startseite', home: true, type: 'STANDARD', content: [{ id: 'a', type: 'hero' }], seo: {}, translations: {} };

/** A promise the test settles by hand, to order two answers the way a slow network can. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => fetchPage.mockReset());

describe('usePage', () => {
  it('is loading until the API answers, then ready with the sections of the page', async () => {
    fetchPage.mockResolvedValue(VIEW);
    const { result } = renderHook(() => usePage('home'));

    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current).toEqual({
      status: 'ready',
      page: { slug: 'home', title: 'Startseite', type: 'STANDARD', sections: [{ id: 'a', type: 'hero' }] },
    });
    expect(fetchPage).toHaveBeenCalledWith('home');
  });

  it('is missing when the API has no such published page', async () => {
    fetchPage.mockResolvedValue(null);
    const { result } = renderHook(() => usePage('entwurf'));

    await waitFor(() => expect(result.current).toEqual({ status: 'missing' }));
  });

  it('is an error with the message of the failure', async () => {
    fetchPage.mockRejectedValue(new Error('Seite konnte nicht geladen werden: 500'));
    const { result } = renderHook(() => usePage('home'));

    await waitFor(() => expect(result.current).toEqual({ status: 'error', message: 'Seite konnte nicht geladen werden: 500' }));
  });

  it('is an error when the page has no list of sections, instead of drawing nothing', async () => {
    fetchPage.mockResolvedValue({ ...VIEW, content: { hero: {} } });
    const { result } = renderHook(() => usePage('home'));

    await waitFor(() => expect(result.current).toEqual({ status: 'error', message: 'The page "home" has no list of sections.' }));
  });

  describe('when the slug changes', () => {
    it('is loading again until the page of the new slug arrives, not the old page under the new slug', async () => {
      const second = deferred<unknown>();
      fetchPage.mockImplementation((slug: string) => (slug === 'neu' ? second.promise : Promise.resolve({ ...VIEW, slug })));
      const { result, rerender } = renderHook(({ slug }) => usePage(slug), { initialProps: { slug: 'alt' } });
      await waitFor(() => expect(result.current.status).toBe('ready'));

      rerender({ slug: 'neu' });
      expect(result.current).toEqual({ status: 'loading' });

      second.resolve({ ...VIEW, slug: 'neu' });
      await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', page: { slug: 'neu' } }));
    });

    it('a late answer for the earlier slug does not replace the page of the current one', async () => {
      const slow = deferred<unknown>();
      fetchPage.mockImplementation((slug: string) => (slug === 'alt' ? slow.promise : Promise.resolve({ ...VIEW, slug })));
      const { result, rerender } = renderHook(({ slug }) => usePage(slug), { initialProps: { slug: 'alt' } });

      rerender({ slug: 'neu' });
      await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', page: { slug: 'neu' } }));

      slow.resolve({ ...VIEW, slug: 'alt' }); // the first request answers last
      await act(async () => {});
      expect(result.current).toMatchObject({ status: 'ready', page: { slug: 'neu' } });
    });

    it('a late failure of the earlier slug does not replace it either', async () => {
      let fail!: (error: Error) => void;
      const failing = new Promise((_resolve, reject) => (fail = reject));
      fetchPage.mockImplementation((slug: string) => (slug === 'alt' ? failing : Promise.resolve({ ...VIEW, slug })));
      const { result, rerender } = renderHook(({ slug }) => usePage(slug), { initialProps: { slug: 'alt' } });

      rerender({ slug: 'neu' });
      await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', page: { slug: 'neu' } }));

      fail(new Error('500'));
      await act(async () => {});
      expect(result.current).toMatchObject({ status: 'ready', page: { slug: 'neu' } });
    });
  });
});
