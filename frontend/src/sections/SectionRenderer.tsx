import React from 'react';
import type { SectionType } from './schema';
import { sectionRegistry } from './registry';
import type { SectionProps } from './types';

/** One section as the page model has it, plus the two things only the renderer knows: its anchor and whether the page loads. */
export type SectionRendererProps = { [T in SectionType]: { type: T } & SectionProps<T> }[SectionType];

export function SectionRenderer({ type, ...props }: SectionRendererProps) {
  const definition = sectionRegistry[type];
  // The type system rules an unknown type out, stored data does not: a section of a type this build does not know is skipped.
  if (!definition) {
    console.error(`SectionRenderer: unknown section type "${type}"`);
    return null;
  }
  // The union of the eight components cannot be called as one; the pair (type, props) is the one the type above guarantees.
  const Component = definition.component as React.ComponentType<typeof props>;
  return <Component {...props} />;
}
