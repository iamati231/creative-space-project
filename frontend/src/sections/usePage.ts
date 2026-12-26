import { useEffect, useState } from 'react';
import api from '../services/api';
import type { PageModel } from './types';

export type PageState =
  | { status: 'loading' }
  /** There is no such page, or it is not published: the API does not tell the two apart. */
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; page: PageModel };

/**
 * The published page `slug` as the pages API serves it: what `/:slug` draws, and what the site draws from once the cutover (24.3.1)
 * makes the pages its source. Until then `/` reads the Settings.
 */
export function usePage(slug: string): PageState {
  const [state, setState] = useState<PageState>({ status: 'loading' });

  useEffect(() => {
    // The answer to an earlier slug must not overwrite the page of the current one.
    let current = true;
    setState({ status: 'loading' });
    api.fetchPage(slug).then(
      (view: any) => {
        if (!current) return;
        if (!view) setState({ status: 'missing' });
        else if (!Array.isArray(view.content)) setState({ status: 'error', message: `The page "${slug}" has no list of sections.` });
        else setState({ status: 'ready', page: { slug: view.slug, title: view.title, type: view.type, sections: view.content } });
      },
      (error: Error) => {
        if (current) setState({ status: 'error', message: error.message });
      },
    );
    return () => {
      current = false;
    };
  }, [slug]);

  return state;
}
