import { expect, type BrowserContext, type Page } from '@playwright/test';
import { makeDeterministic, openSettled } from './stablePage';
import { pinTheme, waitForTheme, type Mode, type Theme } from './themeMatrix';

/**
 * A page of heroes, for the specs of the hero variants (#35). The page is drawn by the mirror route (`/?mirror=<slug>`, which the
 * E2E build has), from the answer of the pages API: here that answer is made up by the test, so that a spec chooses the variants, the
 * picture and the texts without writing to the database it shares with the other specs. The backend's own tests pin that the real API
 * stores and refuses what this page holds (SectionSchemaValidatorTest, PageUrlSafetyTest).
 */
export type Variant = 'default' | 'split' | 'editorial' | 'bento';
export const VARIANTS: Variant[] = ['default', 'split', 'editorial', 'bento'];
/** The variants that draw the picture of the content. */
export const WITH_PICTURE: Variant[] = ['split', 'editorial', 'bento'];

const SLUG = 'hero-e2e';

// Pictures the pages API would not serve: the test answers for these two paths, and for nothing else.
export const PICTURE = '/e2e-hero-picture.svg';
export const WHITE_PICTURE = '/e2e-hero-white.svg';
const SVG: Record<string, string> = {
  [PICTURE]:
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#1d4ed8"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs><rect width="1200" height="900" fill="url(#g)"/>' +
    '<circle cx="820" cy="360" r="220" fill="#ffffff" fill-opacity="0.35"/></svg>',
  // The worst picture for white text: the whitest.
  [WHITE_PICTURE]: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900"><rect width="1200" height="900" fill="#ffffff"/></svg>',
};

export const TEXTS = {
  title: 'Wir bauen Webseiten, die man gern besucht',
  subtitle: 'Klar, schnell und in Ihren Farben: vom ersten Entwurf bis zum Betrieb.',
  primary: 'Kontakt aufnehmen',
  secondary: 'Unsere Arbeiten',
  alt: 'Ein Schreibtisch mit Laptop',
};

export interface HeroSpec {
  variant: Variant;
  /** The id of the section, which is its anchor. */
  id: string;
  /** The path of the picture: one of the two above; none for a hero without one. */
  picture?: string;
  imagePosition?: 'left' | 'right';
  /** Replaces the texts (a long word, say). */
  texts?: Partial<typeof TEXTS>;
}

/**
 * A section that follows the heroes, for a spec that goes from a hero to the section below it (the arrow of A2): a text section whose
 * id is its anchor. `sentences` makes it longer: the end of a page cannot be scrolled up to the top of the screen.
 */
export interface FollowingSpec {
  id: string;
  sentences?: number;
}

function pageOf(heroes: HeroSpec[], following: FollowingSpec[] = []) {
  return {
    slug: SLUG,
    title: 'Hero',
    home: false,
    type: 'STANDARD',
    navVisible: false,
    navOrder: 0,
    seo: null,
    translations: null,
    publishedAt: '2026-06-15T12:00:00',
    content: [
      ...heroes.map(({ variant, id, picture, imagePosition, texts }) => {
        const t = { ...TEXTS, ...texts };
        return {
          id,
          type: 'hero',
          variant,
          visible: true,
          anchor: id,
          content: {
            title: t.title,
            subtitle: t.subtitle,
            buttons: { primary: { label: t.primary, href: '#contact' }, secondary: { label: t.secondary, href: '#portfolio' } },
            ...(picture ? { image: { src: picture, alt: t.alt } } : {}),
            ...(imagePosition ? { imagePosition } : {}),
          },
        };
      }),
      ...following.map(({ id, sentences = 4 }) => ({
        id,
        type: 'custom',
        variant: 'text',
        visible: true,
        anchor: id,
        content: { title: id, text: `${TEXTS.subtitle} `.repeat(sentences) },
      })),
    ],
  };
}

/**
 * The icon font comes from a CDN, which the specs do not reach (stablePage): without it an icon is an empty box and the buttons
 * are measured without the icon that every visitor sees in them. This answers for the stylesheet, for the icons of the hero
 * buttons only (the other pictures of the specs stay as they were), with the part of it that is
 * layout, as the real one has it (an inline-block with a line height of 1, whose content is one character, on the baseline), and a
 * disc where the glyph would be. Call it on the page, or on the context for a page that opens others.
 */
const ICON_STAND_IN =
  '.hero-buttons .fas{display:inline-block;font-style:normal;line-height:1}' + ".hero-buttons .fas::before{content:'\\25CF'}";
export async function standInForIcons(where: Page | BrowserContext): Promise<void> {
  await where.route(
    (url) => url.hostname === 'cdnjs.cloudflare.com' && url.pathname.includes('font-awesome'),
    (route) => route.fulfill({ contentType: 'text/css', body: ICON_STAND_IN }),
  );
}

// Nothing moves in the heroes by itself, but the theme changes what is drawn once it has arrived: this ends the transitions that
// this causes, so that a colour that is read is the colour that is shown. Not scroll-behavior (unlike prefers-reduced-motion,
// base.css): hero-scroll-link.spec.ts opens a page through here and still needs the real, test-controlled one.
const NO_MOTION_PATH = '/__e2e-no-motion.css';
const NO_MOTION = '*, *::before, *::after { transition: none !important; animation: none !important; }';
/** Ends transitions and animations from here on. A same-origin stylesheet `<link>`, not a `<style>` tag: CSP's style-src allows
 * 'self' but not unsafe-inline (#84). */
export async function endMotion(page: Page): Promise<void> {
  await page.route((url) => url.pathname === NO_MOTION_PATH, (route) => route.fulfill({ contentType: 'text/css', body: NO_MOTION }));
  await page.addStyleTag({ url: NO_MOTION_PATH });
}

/**
 * Opens a page that holds `heroes`, in one theme and one mode, and returns when it is settled. The page has a hero section for each
 * of them (`section#<id>`), and after them the sections of `following`, if there are any.
 */
export async function openHeroes(
  page: Page,
  baseURL: string,
  heroes: HeroSpec[],
  { theme = 'classic', mode = 'light', following = [] }: { theme?: Theme; mode?: Mode; following?: FollowingSpec[] } = {},
): Promise<void> {
  await makeDeterministic(page, baseURL);
  await standInForIcons(page);
  const problems = await pinTheme(page, theme, mode);
  await page.route((url) => url.pathname in SVG, (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG[new URL(route.request().url()).pathname] }));
  await page.route((url) => url.pathname === `/api/pages/${SLUG}`, (route) => route.fulfill({ json: { success: true, message: 'OK', data: pageOf(heroes, following) } }));

  await openSettled(page, `/?mirror=${SLUG}`, [...heroes, ...following].map((section) => section.id));
  await waitForTheme(page, theme, mode);
  await endMotion(page);
  expect(problems, 'the real branding and settings answers, before the theme was put on them').toEqual([]);
}
