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

/** A new section id. `crypto.randomUUID` exists only on https and localhost, `getRandomValues` over plain http too. */
export function newId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // the RFC's variant
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

/** A copy of `section` with an id of its own, and an anchor that is none of `existingAnchors`. */
export function duplicateSection(section: Section, existingAnchors: readonly string[]): Section {
  // Through JSON: the content is JSON, and jsdom has no structuredClone.
  const copy: Section = JSON.parse(JSON.stringify(section));
  copy.id = newId();
  copy.anchor = uniqueAnchor(section.anchor, existingAnchors);
  return copy;
}
