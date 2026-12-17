import { type Page } from '@playwright/test';
import { makeDeterministic, openSettled } from './stablePage';
import { pinTheme, waitForTheme, type Mode, type Theme } from './themeMatrix';
import { NO_MOTION } from './heroPage';

export type ServicesVariant = 'default' | 'bento' | 'list' | 'split';
export const VARIANTS: ServicesVariant[] = ['default', 'bento', 'list', 'split'];

const SLUG = 'services-e2e';

const ITEMS = [
  { icon: 'fas fa-globe', title: 'Webdesign', text: 'Responsive Webseiten für jeden Anspruch.', delay: 0 },
  { icon: 'fas fa-code', title: 'Entwicklung', text: 'Individuelle Softwarelösungen vom Fachmann.', delay: 100 },
  { icon: 'fas fa-paint-brush', title: 'Branding', text: 'Visuelle Identitäten, die im Gedächtnis bleiben.', delay: 200 },
  { icon: 'fas fa-rocket', title: 'Launch', text: 'Von der Idee zur laufenden Plattform.', delay: 300 },
];

function pageOf(variant: ServicesVariant) {
  return {
    slug: SLUG,
    title: 'Services E2E',
    home: false,
    type: 'STANDARD',
    navVisible: false,
    navOrder: 0,
    seo: null,
    translations: null,
    publishedAt: '2026-06-15T12:00:00',
    content: [
      {
        id: 'services',
        type: 'services',
        variant,
        visible: true,
        anchor: 'services',
        content: { sectionTitle: 'Unsere Leistungen', items: ITEMS },
      },
    ],
  };
}

export async function openServices(
  page: Page,
  baseURL: string,
  variant: ServicesVariant,
  { theme = 'classic', mode = 'light' }: { theme?: Theme; mode?: Mode } = {},
): Promise<void> {
  await makeDeterministic(page, baseURL);
  await pinTheme(page, theme, mode);
  await page.route(
    (url) => url.pathname === `/api/pages/${SLUG}`,
    (route) => route.fulfill({ json: { success: true, message: 'OK', data: pageOf(variant) } }),
  );
  await openSettled(page, `/?mirror=${SLUG}`, ['services']);
  await waitForTheme(page, theme, mode);
  await page.addStyleTag({ content: NO_MOTION });
}
