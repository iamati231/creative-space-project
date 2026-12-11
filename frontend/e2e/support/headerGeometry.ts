import type { Page } from '@playwright/test';

/**
 * The geometry of the site header, measured on the real boxes (epic #24, issue #35: the utility bar of a phone). Up to
 * `COMPACT_UP_TO` px the navigation is the menu, and the language and the colour mode are one pill; above it the inline navigation
 * and the two controls of the wide header are drawn. `headerViolations` says what is wrong with one measurement, in words, so that a
 * spec can collect them over many sizes and fail once with all of them.
 */
export const COMPACT_UP_TO = 992;
/** The size of a touch target (WCAG 2.5.5, and the size the site holds itself to: #30). */
export const TARGET = 44;
/** The pill of the compact header is no wider than this: the two controls of the old one took 146px with the gap between them. */
export const MAX_GROUP_WIDTH = 116;
/** The compact header is its controls (44px) and .5rem above and below them. */
export const MAX_COMPACT_HEIGHT = 61;
const EPS = 0.5;

export interface Box {
  x: number;
  y: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface HeaderGeometry {
  /** The width the page is laid out in. */
  viewport: number;
  /** The width the page needs: more than the viewport is a horizontal scroll bar. */
  pageWidth: number;
  /** How far the content of the header is wider than the header (its controls run off the screen). */
  barOverflow: number;
  header: Box;
  logo: Box;
  lang: Box;
  theme: Box;
  /** The hamburger: not drawn on a wide screen. */
  menu: Box | null;
  /** The inline navigation: not drawn where the navigation is the menu. */
  nav: Box | null;
  /** The pill of language and colour mode: not a box on a wide screen. */
  group: Box | null;
  /** The sun, moon or half disc of the colour mode button: only in the compact header. */
  icon: Box | null;
  /** The track of the switch: only on a wide screen. */
  track: Box | null;
}

export async function measureHeader(page: Page): Promise<HeaderGeometry> {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const display = getComputedStyle(el).display;
      if (display === 'none' || display === 'contents') return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const bar = document.querySelector('.header-container') as HTMLElement;
    return {
      viewport: document.documentElement.clientWidth,
      pageWidth: document.documentElement.scrollWidth,
      barOverflow: bar.scrollWidth - bar.clientWidth,
      header: box('header.header')!,
      logo: box('header .logo')!,
      lang: box('.lang-toggle')!,
      theme: box('.dark-mode-toggle')!,
      menu: box('.mobile-menu-btn'),
      nav: box('header .nav'),
      group: box('.header-utility'),
      icon: box('.toggle-icon'),
      track: box('.toggle-track'),
    };
  });
}

const round = (n: number) => Math.round(n * 10) / 10;
const centre = (b: Box) => (b.y + b.bottom) / 2;
const near = (a: number, b: number, tolerance = EPS) => Math.abs(a - b) <= tolerance;

/**
 * What is wrong with one measurement of the header, in words; none when it is right. The minimal header has no inline navigation at any
 * width: its menu button is drawn on a wide screen as well, behind the two controls (`minimal`).
 */
export function headerViolations(g: HeaderGeometry, where: string, minimal = false): string[] {
  const out: string[] = [];
  const bad = (what: string) => out.push(`${where} @${g.viewport}px: ${what}`);

  if (g.pageWidth > g.viewport) bad(`the page is ${g.pageWidth - g.viewport}px wider than the screen`);
  if (g.barOverflow > 0) bad(`the content of the header is ${g.barOverflow}px wider than the header`);

  const controls: Array<[string, Box | null]> = [['logo', g.logo], ['language', g.lang], ['colour mode', g.theme], ['menu', g.menu]];
  for (const [name, b] of controls) {
    if (!b) continue;
    if (b.x < -EPS || b.right > g.viewport + EPS) bad(`${name} spans ${round(b.x)}..${round(b.right)}px, outside the screen`);
    if (b.width < TARGET - EPS || b.height < TARGET - EPS) bad(`${name} is ${round(b.width)}x${round(b.height)}px, a touch target needs ${TARGET}x${TARGET}`);
  }

  if (g.viewport > COMPACT_UP_TO) {
    // The wide header: the inline navigation between the logo and the controls, with room on each side of it (none in the minimal one).
    if (minimal) {
      if (g.nav) bad('the inline navigation is drawn in the minimal header: its navigation is the menu, on every screen');
      if (!g.menu) bad('the menu button is missing in the minimal header');
      else if (g.menu.x < g.theme.right - EPS) bad(`the menu button starts ${round(g.menu.x)}px, the colour mode switch ends ${round(g.theme.right)}px: they overlap`);
    } else {
      if (g.menu) bad('the menu button is drawn where the navigation is inline');
      if (!g.nav) {
        bad('the inline navigation is missing');
      } else {
        if (g.nav.x < g.logo.right + 8) bad(`the navigation starts ${round(g.nav.x)}px, ${round(g.nav.x - g.logo.right)}px after the logo: no room between them`);
        if (g.lang.x < g.nav.right + 8) bad(`the language button starts ${round(g.lang.x)}px, ${round(g.lang.x - g.nav.right)}px after the navigation: no room between them`);
      }
    }
    if (g.group) bad('language and colour mode are a box on a wide screen: they are laid out as two controls there');
    if (!g.track) bad('the switch has no track on a wide screen');
    if (g.icon) bad('the icon of the compact colour mode button is drawn on a wide screen');
    // The control at the right edge: with long labels the row is wider than the content of the container and the control stands in its padding
    // (about 20px of its 32px with the Turkish labels at 993px, in a font wider than any a phone or a laptop has), but never closer to the screen than 8px.
    const last = minimal && g.menu ? g.menu : g.theme;
    if (last.right > g.viewport - 8) bad(`the control at the right edge ends ${round(last.right)}px: less than 8px from the edge of ${g.viewport}px`);
    return out;
  }

  // The compact header: logo left, one pill of the two controls, the menu button right.
  if (g.nav) bad('the inline navigation is drawn where it does not fit: the navigation is the menu here');
  if (!g.menu) bad('the menu button is missing');
  if (g.track) bad('the track of the switch is drawn: the colour mode is a button with an icon here');
  if (!g.icon) {
    bad('the colour mode button has no icon');
  } else if (!near(g.icon.width, 20, 1) || !near(g.icon.height, 20, 1)) {
    bad(`the icon is ${round(g.icon.width)}x${round(g.icon.height)}px, 20x20 is what it is drawn at`);
  }
  if (g.header.height > MAX_COMPACT_HEIGHT) bad(`the header is ${round(g.header.height)}px high, ${MAX_COMPACT_HEIGHT - 1}px is its controls and the padding`);

  const { group } = g;
  if (!group) {
    bad('language and colour mode are not one group');
    return out;
  }
  // One unit: the pill is exactly the two controls, side by side, as high as a target, with nothing between them.
  if (!near(g.lang.height, g.theme.height) || !near(g.lang.y, g.theme.y)) {
    bad(`the two controls are ${round(g.lang.height)}px (at ${round(g.lang.y)}) and ${round(g.theme.height)}px (at ${round(g.theme.y)}) high: not the same height on the same line`);
  }
  if (!near(group.height, TARGET) || !near(group.y, g.lang.y)) bad(`the pill is ${round(group.height)}px high at ${round(group.y)}, the controls are ${TARGET}px at ${round(g.lang.y)}`);
  if (!near(g.theme.x, g.lang.right)) bad(`the controls are ${round(g.theme.x - g.lang.right)}px apart: they are one pill, side by side`);
  if (!near(group.x, g.lang.x) || !near(group.right, g.theme.right)) {
    bad(`the pill spans ${round(group.x)}..${round(group.right)}px, its controls ${round(g.lang.x)}..${round(g.theme.right)}px`);
  }
  if (group.width > MAX_GROUP_WIDTH) bad(`the pill is ${round(group.width)}px wide, ${MAX_GROUP_WIDTH}px at most: the two controls were 146px`);

  // Logo, pill and menu button on one line, in the middle of the header.
  const lines: Array<[string, Box | null]> = [['logo', g.logo], ['pill', group], ['menu', g.menu]];
  for (const [name, b] of lines) {
    if (b && !near(centre(b), centre(g.header), 1)) bad(`the ${name} is centred at ${round(centre(b))}px, the header at ${round(centre(g.header))}px`);
  }

  // Nothing on top of anything else, and air between the logo and the pill even at 320px.
  if (g.logo.right > group.x - 8) bad(`the logo ends ${round(g.logo.right)}px, the pill starts ${round(group.x)}px: less than 8px between them`);
  if (g.menu && group.right > g.menu.x + EPS) bad(`the pill ends ${round(group.right)}px, the menu button starts ${round(g.menu.x)}px: they overlap`);
  return out;
}
