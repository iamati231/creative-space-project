import { expect, type Page } from '@playwright/test';
import { makeDeterministic, openSettled } from './stablePage';
import { pinTheme, waitForTheme, type Mode, type Theme } from './themeMatrix';
import { NO_MOTION } from './heroPage';
import { serveContent } from './urlSafety';

/**
 * The home page with one header variant, in one theme and one colour mode, and a navigation with the labels of one language: for the specs that
 * ask what the header does at every size (header-matrix.spec.ts, epic #24, issue #35). The variant is the branding setting the site reads it
 * from (header-variants.spec.ts pins it the same way), the labels are written into the answer of the content API, and the colour mode is what
 * a visitor has stored, with the system on one side or the other when it is "auto".
 */
export type HeaderVariant = 'classic' | 'floating' | 'minimal';
export const HEADER_VARIANTS: HeaderVariant[] = ['classic', 'floating', 'minimal'];

/** The colour mode of the visitor: one they chose, or "auto" with the system in each of its two schemes. */
export type Appearance = 'light' | 'dark' | 'auto (system light)' | 'auto (system dark)';
export const APPEARANCES: Appearance[] = ['light', 'dark', 'auto (system light)', 'auto (system dark)'];

// Six links, as the seed has them. German is the seed itself; English is what the translations of the site say. Turkish is not a language of
// the interface (it has German and English: the toggle of the header switches between those two), but a site's own navigation can be written
// in it, and its words are longer than the German ones. (Labels longer than these do not fit inline at the width of a small laptop, with the
// breakpoint at 992px or at any other: the breakpoint is a number of the stylesheet, the labels are the visitor's to write.)
export const LABEL_SETS = {
  de: ['Home', 'Über uns', 'Leistungen', 'Portfolio', 'Blog', 'Kontakt'],
  en: ['Home', 'About us', 'Services', 'Portfolio', 'Blog', 'Contact'],
  tr: ['Ana Sayfa', 'Hakkımızda', 'Hizmetlerimiz', 'Portföy', 'Blog', 'İletişim'],
} as const;
export type LabelSet = keyof typeof LABEL_SETS;

export interface HeaderOptions {
  variant: HeaderVariant;
  theme?: Theme;
  appearance?: Appearance;
  /** Writes these labels over those of the seed; none: the seed and the translations as the stack has them. */
  labels?: LabelSet;
}

/** The mode that is stored for the visitor, and the one that is drawn. */
function modes(appearance: Appearance): { stored: Mode | 'auto'; drawn: Mode; system: 'light' | 'dark' } {
  if (appearance === 'light' || appearance === 'dark') return { stored: appearance, drawn: appearance, system: 'light' };
  const system = appearance === 'auto (system dark)' ? 'dark' : 'light';
  return { stored: 'auto', drawn: system, system };
}

/** Opens the home page and returns when the header is the one asked for and the page is settled. Enough room below the fold to scroll. */
export async function openHeader(page: Page, baseURL: string, { variant, theme = 'classic', appearance = 'light', labels }: HeaderOptions): Promise<void> {
  const { stored, drawn, system } = modes(appearance);
  await page.emulateMedia({ colorScheme: system });
  await makeDeterministic(page, baseURL);
  const problems = await pinTheme(page, theme, stored, { 'header.variant': variant });
  if (labels) {
    await serveContent(page, (content) => {
      const links = JSON.parse(content['content.header.navLinks']);
      links.forEach((link: { label: string }, i: number) => { link.label = LABEL_SETS[labels][i] ?? link.label; });
      return { ...content, 'content.header.navLinks': JSON.stringify(links) };
    });
  }
  await openSettled(page, '/');
  await waitForTheme(page, theme, drawn);
  await expect(page.locator('header.header')).toHaveAttribute('data-header-variant', variant);
  await page.addStyleTag({ content: NO_MOTION });
  expect(problems, 'the real branding and settings answers, before the theme was put on them').toEqual([]);
}

export async function resize(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => void document.body.offsetHeight); // the layout of the new size, before it is measured
}

/** On the top of the page the header is over the hero; scrolled past 100px it is the bar (class `sticky`). */
export async function scrollTo(page: Page, where: 'top' | 'bar'): Promise<void> {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), where === 'top' ? 0 : 400);
  const header = page.locator('header.header');
  if (where === 'bar') await expect(header, 'scrolled past 100px, the header is the bar').toHaveClass(/sticky/);
  else await expect(header, 'at the top of the page, the header is over the hero').not.toHaveClass(/sticky/);
}
