/**
 * Compile-time tests of the section model. Nothing imports this file and it runs no code: `yarn build` type-checks every
 * file under src/, and a `@ts-expect-error` that stops being an error (TS2578) fails that build. (Jest does not type-check,
 * and the build skips the *.test.* files, so these checks cannot live in schema.test.ts.)
 */
import type { Section, SectionType } from './schema';

const aString: string = 'hero';
const section = { id: 'a', visible: true, anchor: 'a', content: {} };

export const checks = [
  // `type` is a strict union: a plain string is not a section type, an unknown name is not either.
  // @ts-expect-error
  aString as string satisfies SectionType,
  // @ts-expect-error
  'carousel' satisfies SectionType,

  // A variant belongs to its type.
  // @ts-expect-error
  { ...section, type: 'hero', variant: 'text' } satisfies Section,
  // @ts-expect-error
  { ...section, type: 'custom', variant: 'default' } satisfies Section,

  // The envelope is closed: a key it does not know is a typo.
  // @ts-expect-error
  { ...section, type: 'hero', variant: 'default', visble: false } satisfies Section,

  // Valid ones, so the lines above fail for the reason they name and not because the model is unusable.
  { ...section, type: 'hero', variant: 'default' } satisfies Section,
  { ...section, type: 'custom', variant: 'cards', content: { cards: [{ title: 'a', anything: 1 }] } } satisfies Section,
  // The content is open: a field the schema does not know is allowed.
  { ...section, type: 'hero', variant: 'default', content: { title: 'a', unknownField: { nested: true } } } satisfies Section,
];
