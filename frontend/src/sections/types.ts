import type { Section, SectionType } from './schema';

export type VariantOf<T extends SectionType> = Extract<Section, { type: T }>['variant'];
export type ContentOf<T extends SectionType> = Extract<Section, { type: T }>['content'];

/** The page as the renderer needs it: what the pages API serves (`PublicPageView`), reduced to what is drawn. */
export interface PageModel {
  slug: string;
  title: string;
  type: 'STANDARD' | 'BLOG_POST' | 'BLOG_INDEX';
  sections: Section[];
}

/** What the renderer hands a section component: the parts of the section it needs, nothing of the page around it. */
export interface SectionProps<T extends SectionType> {
  content: ContentOf<T>;
  variant: VariantOf<T>;
  /** The element id the navigation links to. Each component falls back to the id it has always had. */
  anchor?: string;
  /** The page is still loading: a section with a status line shows that instead of an empty state. */
  loading?: boolean;
}
