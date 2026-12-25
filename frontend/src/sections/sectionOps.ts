import type { Section } from './schema';

/** The longest anchor the schema accepts. */
const MAX_ANCHOR = 100;

/**
 * `anchor` if it is none of `existingAnchors`, else the first of `anchor-2`, `anchor-3`, … that is none, with `anchor` cut where
 * the schema would refuse the length. An empty anchor stays empty.
 */
export function uniqueAnchor(anchor: string, existingAnchors: readonly string[]): string {
  let candidate = anchor;
  for (let n = 2; anchor && existingAnchors.includes(candidate); n++) {
    const suffix = `-${n}`;
    candidate = anchor.slice(0, MAX_ANCHOR - suffix.length) + suffix;
  }
  return candidate;
}

/** A copy of `section` with an id of its own, and an anchor that is none of `existingAnchors`. */
export function duplicateSection(section: Section, existingAnchors: readonly string[]): Section {
  // Through JSON: the content is JSON, and jsdom has no structuredClone.
  const copy: Section = JSON.parse(JSON.stringify(section));
  copy.id = crypto.randomUUID();
  copy.anchor = uniqueAnchor(section.anchor, existingAnchors);
  return copy;
}
