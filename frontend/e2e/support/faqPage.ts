import { type Page } from '@playwright/test';
import { makeDeterministic, openSettled } from './stablePage';
import { pinTheme, waitForTheme, type Mode, type Theme } from './themeMatrix';

export type FaqVariant = 'accordion' | 'split';
export const VARIANTS: FaqVariant[] = ['accordion', 'split'];

const SLUG = 'faq-e2e';

const ITEMS = [
  { question: 'Was kostet eine Website?', answer: 'Der Preis hängt vom Umfang ab.' },
  { question: 'Wie lange dauert die Umsetzung?', answer: 'Typisch 4–8 Wochen.' },
  { question: 'Bieten Sie Support an?', answer: 'Ja, mit SLA-Option.' },
];

function pageOf(variant: FaqVariant) {
  return {
    slug: SLUG,
    title: 'FAQ E2E',
    home: false,
    type: 'STANDARD',
    navVisible: false,
    navOrder: 0,
    seo: null,
    translations: null,
    publishedAt: '2026-06-15T12:00:00',
    content: [
      {
        id: 'faq',
        type: 'faq',
        variant,
        visible: true,
        anchor: 'faq',
        content: { sectionTitle: 'Häufige Fragen', items: ITEMS },
      },
    ],
  };
}

export async function openFaq(
  page: Page,
  baseURL: string,
  variant: FaqVariant,
  { theme = 'classic', mode = 'light' }: { theme?: Theme; mode?: Mode } = {},
): Promise<void> {
  await makeDeterministic(page, baseURL);
  await pinTheme(page, theme, mode);
  await page.route(
    (url) => url.pathname === `/api/pages/${SLUG}`,
    (route) => route.fulfill({ json: { success: true, message: 'OK', data: pageOf(variant) } }),
  );
  await openSettled(page, `/?mirror=${SLUG}`, ['faq']);
  await waitForTheme(page, theme, mode);
}
