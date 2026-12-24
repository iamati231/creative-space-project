/**
 * The header on the home page is transparent with white text, which needs the dark band of a hero under it. Where the first thing the page
 * draws is not a hero, it has its solid bar (`.solid`, App.css).
 */
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MainSite from './MainSite';

let mockContent: any;
let mockFlags: Record<string, boolean>;
jest.mock('../context/ContentContext', () => ({ useContent: () => mockContent }));
jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ getLogo: () => ({ text: 'CreativeSpace', display: 'text' }), colorMode: 'light', setColorMode: () => {} }),
}));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getUiSetting: (_category: string, _key: string, fallback: string) => fallback,
    getFeatureEnabled: (key: string, fallback: boolean) => (key in mockFlags ? mockFlags[key] : fallback),
  }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'de' } }) }));
jest.mock('./Footer', () => ({ __esModule: true, default: () => null }));
jest.mock('../sections/SectionRenderer', () => ({ SectionRenderer: () => null }));

// A plain function and not a jest.fn(): the setup of Create React App resets every mock implementation before each test.
beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, addEventListener() {}, removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

const block = (id: string, enabled = true) => ({ id, enabled });

test.each<[string, ReturnType<typeof block>[], Record<string, boolean>, boolean]>([
  ['the hero is first', [block('hero'), block('about')], {}, false],
  ['another section is first', [block('about'), block('hero')], {}, true],
  ['the hero is switched off', [block('hero', false), block('about')], {}, true],
  ['the section before the hero is off by its feature flag', [block('blog'), block('hero')], { 'feature.blog.enabled': false }, false],
])('%s', (_name, blockOrder, flags, solid) => {
  mockFlags = flags;
  mockContent = { header: { navLinks: [] }, blockOrder };

  const { container } = render(<MemoryRouter><MainSite /></MemoryRouter>);

  expect(container.querySelector('header')!.classList.contains('solid')).toBe(solid);
});
