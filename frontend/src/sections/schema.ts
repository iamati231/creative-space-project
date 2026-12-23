/**
 * The page model (Epic #24, issue #34): the one definition of what a section is.
 *
 * `yarn schema:generate` turns this file into the JSON Schema the backend validates every written page against
 * (backend/creative-space-backend/src/main/resources/sections/section-schema.json), and `yarn schema:check` fails
 * when the committed schema no longer matches it. Edit the types here, never the JSON. Keep them to plain interfaces,
 * literal unions and optional fields: the generator does not understand every TypeScript feature, and a construct it
 * cannot express fails the check instead of producing a wrong schema.
 *
 * Three rules, each pinned by a test in schema.test.ts:
 *  - The envelope is closed: a typo in `type`, `variant` or any other key of a section is refused.
 *  - Everything below `content` is open (`Open`): a field this file does not know is allowed and kept. Nothing removes it
 *    silently, neither a save, a restore, an import nor a rebuild, and the renderer ignores it.
 *  - `@x-translatable true` marks the strings that go through a page's translation snapshot (the editor and the
 *    translation service need to know them). It becomes the schema keyword `x-translatable`.
 */

export type SectionType = 'hero' | 'about' | 'services' | 'portfolio' | 'blog' | 'contact' | 'custom' | 'blog-post' | 'header' | 'footer' | 'gallery' | 'rich-text' | 'cta' | 'timeline' | 'testimonials' | 'faq';

/** The mark of an open object: unknown fields are allowed (the generator emits no `additionalProperties: false` for it). */
interface Open {
  [extra: string]: unknown;
}

interface Link extends Open {
  /** @x-translatable true */
  label?: string;
  href?: string;
}

interface Image extends Open {
  src?: string;
  /** @x-translatable true */
  alt?: string;
}

// ── Content of each section type: what the components read today and what the Settings migration writes ──

interface HeroButtons extends Open {
  primary?: Link;
  secondary?: Link;
}
interface HeroContent extends Open {
  /** @x-translatable true */
  title?: string;
  /** @x-translatable true */
  subtitle?: string;
  buttons?: HeroButtons;
  /** The picture of the variants split, editorial and bento. The default layout draws none. */
  image?: Image;
  /** Split only: the side of the text the image is on (right when absent). On the left it comes first in the reading order, too. */
  imagePosition?: 'left' | 'right';
}

interface Stat extends Open {
  value?: string;
  /** @x-translatable true */
  label?: string;
}
interface AboutContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  /** @x-translatable true */
  heading?: string;
  /** @x-translatable true */
  badge?: string;
  /** @x-translatable true */
  paragraphs?: string[];
  stats?: Stat[];
  button?: Link;
  image?: Image;
}

interface ServiceItem extends Open {
  icon?: string;
  /** @x-translatable true */
  title?: string;
  /** @x-translatable true */
  text?: string;
  /** The AOS animation delay in milliseconds. */
  delay?: number;
}
interface ServicesContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  items?: ServiceItem[];
}

interface Slide extends Open {
  /** The background image. */
  bg?: string;
  /** @x-translatable true */
  title?: string;
  /** @x-translatable true */
  subtitle?: string;
  /** @x-translatable true */
  tag?: string;
}
interface PortfolioContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  slides?: Slide[];
}

/** The blog section carries no posts: they are pages of their own (type `blog-post`). */
interface BlogContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  /** @x-translatable true */
  readMoreLabel?: string;
}

interface ContactInfo extends Open {
  address?: string;
  phone?: string;
  email?: string;
}
interface Social extends Open {
  icon?: string;
  href?: string;
  /**
   * The accessible name of the icon-only link; without it the name comes from the icon class.
   * @x-translatable true
   */
  label?: string;
}
/** The labels and messages of the contact form: all of them are shown to the visitor. */
interface ContactForm extends Open {
  /** @x-translatable true */
  namePlaceholder?: string;
  /** @x-translatable true */
  emailPlaceholder?: string;
  /** @x-translatable true */
  subjectPlaceholder?: string;
  /** @x-translatable true */
  messagePlaceholder?: string;
  /** @x-translatable true */
  dropzoneText?: string;
  /** @x-translatable true */
  dropzoneDragging?: string;
  /** @x-translatable true */
  dropzoneHint?: string;
  /** @x-translatable true */
  uploadLabel?: string;
  /** @x-translatable true */
  submitLabel?: string;
  /** @x-translatable true */
  sendingLabel?: string;
  /** @x-translatable true */
  successMsg?: string;
}
interface ContactContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  /** @x-translatable true */
  heading?: string;
  /** @x-translatable true */
  subtext?: string;
  info?: ContactInfo;
  socials?: Social[];
  form?: ContactForm;
}

interface Card extends Open {
  /** @x-translatable true */
  title?: string;
  /** @x-translatable true */
  text?: string;
  image?: string;
}
/** A custom section of the legacy Page Builder, without its `id` (the envelope has it) and its `template` (the variant). */
interface CustomContent extends Open {
  /** @x-translatable true */
  title?: string;
  /** @x-translatable true */
  heading?: string;
  /** @x-translatable true */
  text?: string;
  cards?: Card[];
  button?: Link;
}

/** Structural sections: content is managed via branding settings, not the section envelope. */
interface HeaderContent extends Open {}
interface FooterContent extends Open {}

// ── Stub section types (#39): registered so the Admin UI can enumerate variants; UI implemented in #40 ──

interface GalleryContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  images?: Image[];
}

interface RichTextContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  /** @x-translatable true */
  content?: string;
}

interface CtaContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  /** @x-translatable true */
  heading?: string;
  /** @x-translatable true */
  text?: string;
  button?: Link;
}

interface TimelineItem extends Open {
  /** @x-translatable true */
  title?: string;
  /** @x-translatable true */
  text?: string;
  date?: string;
}
interface TimelineContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  items?: TimelineItem[];
}

interface TestimonialItem extends Open {
  /** @x-translatable true */
  text?: string;
  author?: string;
  image?: string;
}
interface TestimonialsContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  items?: TestimonialItem[];
}

interface FaqItem extends Open {
  /** @x-translatable true */
  question?: string;
  /** @x-translatable true */
  answer?: string;
}
interface FaqContent extends Open {
  /** @x-translatable true */
  sectionTitle?: string;
  items?: FaqItem[];
}

/** A blog post as the page of its own, without its `published` flag (that is the page's published revision). */
interface BlogPostContent extends Open {
  /** @x-translatable true */
  title?: string;
  /** @x-translatable true */
  excerpt?: string;
  /** @x-translatable true */
  content?: string;
  image?: string;
  date?: string;
  author?: string;
  /** @x-translatable true */
  tags?: string[];
}

// ── The envelope: closed, and one alternative per type and its variants ──

interface Envelope<T extends SectionType, V extends string, C> {
  /**
   * Unique within a page: the translation snapshot keys depend on it.
   * @minLength 1
   */
  id: string;
  type: T;
  variant: V;
  visible: boolean;
  /**
   * The element id the navigation links to.
   * @minLength 1
   * @maxLength 100
   */
  anchor: string;
  content: C;
}

/**
 * A discriminated union: `type` is a strict union without a `string` escape hatch, and a variant belongs to its type.
 * `default` is the layout every section has today; the other variants are added next to it (hero: split, editorial, bento).
 */
export type Section =
  | Envelope<'hero', 'default' | 'split' | 'editorial' | 'bento', HeroContent>
  | Envelope<'about', 'default' | 'editorial' | 'statistics', AboutContent>
  | Envelope<'services', 'default' | 'bento' | 'list' | 'split', ServicesContent>
  | Envelope<'portfolio', 'default' | 'grid' | 'masonry' | 'featured', PortfolioContent>
  | Envelope<'blog', 'default' | 'magazine' | 'featured', BlogContent>
  | Envelope<'contact', 'default' | 'minimal' | 'full-width', ContactContent>
  | Envelope<'custom', 'text' | 'cards', CustomContent>
  | Envelope<'blog-post', 'default', BlogPostContent>
  | Envelope<'header', 'classic' | 'floating' | 'minimal', HeaderContent>
  | Envelope<'footer', 'large-cta' | 'minimal' | 'multi-column', FooterContent>
  | Envelope<'gallery', 'grid' | 'masonry' | 'lightbox', GalleryContent>
  | Envelope<'rich-text', 'default', RichTextContent>
  | Envelope<'cta', 'default', CtaContent>
  | Envelope<'timeline', 'default', TimelineContent>
  | Envelope<'testimonials', 'grid' | 'featured', TestimonialsContent>
  | Envelope<'faq', 'accordion' | 'split', FaqContent>;
