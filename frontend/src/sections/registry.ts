import type { Section, SectionType } from './schema';

type VariantOf<T extends SectionType> = Extract<Section, { type: T }>['variant'];

export interface SectionDefinition<T extends SectionType> {
  /** Every variant the schema accepts for the type; the first one is the layout a new section starts with. */
  allowedVariants: readonly [VariantOf<T>, ...VariantOf<T>[]];
}

/**
 * One entry per section type. The mapped type is exhaustive: a type added to `Section` without an entry here, or an entry
 * for a type that does not exist, does not compile (`yarn build` type-checks). A variant that is not in the schema does
 * not compile either, and registry.test.ts checks the other direction: that no variant of the schema is missing.
 */
export const sectionRegistry: { [T in SectionType]: SectionDefinition<T> } = {
  hero: { allowedVariants: ['default'] },
  about: { allowedVariants: ['default'] },
  services: { allowedVariants: ['default'] },
  portfolio: { allowedVariants: ['default'] },
  blog: { allowedVariants: ['default'] },
  contact: { allowedVariants: ['default'] },
  custom: { allowedVariants: ['text', 'cards'] },
  'blog-post': { allowedVariants: ['default'] },
};
