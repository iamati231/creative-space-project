import { type Page } from '@playwright/test';
import { makeDeterministic, openSettled } from './stablePage';
import { pinTheme, waitForTheme, type Mode, type Theme } from './themeMatrix';

export type GalleryVariant = 'grid' | 'masonry' | 'lightbox';
export const VARIANTS: GalleryVariant[] = ['grid', 'masonry', 'lightbox'];

const SLUG = 'gallery-e2e';

export const IMAGES = [
  { src: 'https://example.com/img1.jpg', alt: 'Bild 1' },
  { src: 'https://example.com/img2.jpg', alt: 'Bild 2' },
  { src: 'https://example.com/img3.jpg', alt: 'Bild 3' },
];

function pageOf(variant: GalleryVariant) {
  return {
    slug: SLUG,
    title: 'Gallery E2E',
    home: false,
    type: 'STANDARD',
    navVisible: false,
    navOrder: 0,
    seo: null,
    translations: null,
    publishedAt: '2026-06-15T12:00:00',
    content: [
      {
        id: 'gallery',
        type: 'gallery',
        variant,
        visible: true,
        anchor: 'gallery',
        content: { sectionTitle: 'Galerie', images: IMAGES },
      },
    ],
  };
}

export async function openGallery(
  page: Page,
  baseURL: string,
  variant: GalleryVariant,
  { theme = 'classic', mode = 'light' }: { theme?: Theme; mode?: Mode } = {},
): Promise<void> {
  await makeDeterministic(page, baseURL);
  await pinTheme(page, theme, mode);
  await page.route(
    (url) => url.pathname === `/api/pages/${SLUG}`,
    (route) => route.fulfill({ json: { success: true, message: 'OK', data: pageOf(variant) } }),
  );
  await openSettled(page, `/?mirror=${SLUG}`, ['gallery']);
  await waitForTheme(page, theme, mode);
}
