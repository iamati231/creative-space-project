import { definitionOf } from './registry';
import type { Section } from './schema';
import type { PageModel } from './types';

type FeatureEnabled = (key: string, fallback: boolean) => boolean;

/** Whether the section is drawn: it is visible, this build knows its type, and on the site its feature flag is not off. */
export function isDrawn(section: Section, mode: 'live' | 'preview', getFeatureEnabled: FeatureEnabled): boolean {
  const definition = definitionOf(section.type);
  if (!section.visible || !definition) return false;
  return !(mode === 'live' && definition.feature && !getFeatureEnabled(definition.feature, true));
}

/** Whether the first thing the site draws of the page is a hero: the transparent header with white text is made for that. */
export function startsWithHero(page: PageModel, getFeatureEnabled: FeatureEnabled): boolean {
  return page.sections.find((section) => isDrawn(section, 'live', getFeatureEnabled))?.type === 'hero';
}
