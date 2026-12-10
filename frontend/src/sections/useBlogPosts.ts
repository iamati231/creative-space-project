import { useContent } from '../context/ContentContext';

/**
 * The posts the blog section lists. They are not content of the section (the schema has no `posts` on `blog`) but the
 * published post pages, so the section reads them itself. Until the cutover (24.3.1) they still come from the Settings.
 */
export function useBlogPosts(): { posts: any[]; loading: boolean } {
  const content = useContent() as any;
  return { posts: content.blog?.posts || [], loading: Boolean(content.isLoading) };
}
