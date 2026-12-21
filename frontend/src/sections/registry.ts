import type { ComponentType } from 'react';
import type { SectionType } from './schema';
import type { SectionProps, VariantOf } from './types';
import Hero from '../components/Hero';
import About from '../components/About';
import Services from '../components/Services';
import Portfolio from '../components/Portfolio';
import Blog from '../components/Blog';
import Contact from '../components/Contact';
import CustomSection from '../components/CustomSection';
import BlogPost from '../components/BlogPost';
import Header from '../components/Header';
import Footer from '../components/Footer';
import SectionPlaceholder from '../components/SectionPlaceholder';

export interface SectionDefinition<T extends SectionType> {
  /** Every variant the schema accepts for the type; the first one is the layout a new section starts with. */
  allowedVariants: readonly [VariantOf<T>, ...VariantOf<T>[]];
  /** Renders a section of the type. It gets the section's content and its variant, nothing of the page around it. */
  component: ComponentType<SectionProps<T>>;
  /** The Settings flag that switches the section off on the live site (decision 10); `preview` ignores it. */
  feature?: string;
}

/**
 * One entry per section type. The mapped type is exhaustive: a type added to `Section` without an entry here, or an entry
 * for a type that does not exist, does not compile (`yarn build` type-checks). A variant that is not in the schema does
 * not compile either, and registry.test.ts checks the other direction: that no variant of the schema is missing.
 */
export const sectionRegistry: { [T in SectionType]: SectionDefinition<T> } = {
  hero: { allowedVariants: ['default', 'split', 'editorial', 'bento'], component: Hero },
  about: { allowedVariants: ['default', 'editorial', 'statistics'], component: About },
  services: { allowedVariants: ['default', 'bento', 'list', 'split'], component: Services },
  portfolio: { allowedVariants: ['default', 'grid', 'masonry', 'featured'], component: Portfolio, feature: 'feature.portfolio.enabled' },
  blog: { allowedVariants: ['default', 'magazine', 'featured'], component: Blog, feature: 'feature.blog.enabled' },
  contact: { allowedVariants: ['default', 'minimal', 'full-width'], component: Contact },
  custom: { allowedVariants: ['text', 'cards'], component: CustomSection },
  'blog-post': { allowedVariants: ['default'], component: BlogPost },
  // Structural sections: rendered by App.js outside the page body; registered here so the Admin UI
  // can enumerate their variants (issue #38). The components read content/variant from context/settings.
  header: { allowedVariants: ['classic', 'floating', 'minimal'], component: Header as ComponentType<SectionProps<'header'>> },
  footer: { allowedVariants: ['large-cta', 'minimal', 'multi-column'], component: Footer as ComponentType<SectionProps<'footer'>> },
  // Stub sections: registered for Admin UI variant enumeration; real UI lands in issue #40.
  gallery: { allowedVariants: ['default'], component: SectionPlaceholder as ComponentType<SectionProps<'gallery'>> },
  'rich-text': { allowedVariants: ['default'], component: SectionPlaceholder as ComponentType<SectionProps<'rich-text'>> },
  cta: { allowedVariants: ['default'], component: SectionPlaceholder as ComponentType<SectionProps<'cta'>> },
  timeline: { allowedVariants: ['default'], component: SectionPlaceholder as ComponentType<SectionProps<'timeline'>> },
  testimonials: { allowedVariants: ['default'], component: SectionPlaceholder as ComponentType<SectionProps<'testimonials'>> },
  faq: { allowedVariants: ['default'], component: SectionPlaceholder as ComponentType<SectionProps<'faq'>> },
};

/**
 * The definition of a section type, or nothing. The type comes from stored data, so only the registry's own entries count:
 * what every object inherits (`constructor`, `toString`, `__proto__`, ...) is not a section type, and a section "of" such a
 * type is as unknown as any other. `hasOwnProperty.call` and not `Object.hasOwn`: the build does not polyfill, and a browser
 * that lacks `Object.hasOwn` would fail on every section.
 */
export function definitionOf(type: string): SectionDefinition<any> | undefined {
  return Object.prototype.hasOwnProperty.call(sectionRegistry, type)
    ? (sectionRegistry as Record<string, SectionDefinition<any>>)[type]
    : undefined;
}
