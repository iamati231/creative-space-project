/**
 * The language and the colour scheme of the header (epic #24, the pill at every width): two controls of their own, in one group, with a name each
 * that a screen reader can say, and a flag that is decoration. The browser specs (header-pill.spec.ts,
 * header-utility.spec.ts, header-matrix.spec.ts) hold what is drawn; this holds what the component says, in jsdom, in both languages.
 */
import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { uiResources } from '../i18nUi';
import Header from './Header';

let mockColorMode = 'light';
let mockVariant = 'floating';
const mockSetColorMode = jest.fn();

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({ header: { brand: 'CreativeSpace', navLinks: [{ label: 'Home', href: '#hero' }] } }),
}));
jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ getLogo: () => ({ text: 'CreativeSpace', display: 'text' }), colorMode: mockColorMode, setColorMode: mockSetColorMode }),
}));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getUiSetting: (_category: string, key: string, fallback: string) => (key === 'header.variant' ? mockVariant : fallback),
    getFeatureEnabled: (_key: string, fallback: boolean) => fallback,
  }),
}));

// A plain function and not a jest.fn(): the setup of Create React App resets every mock implementation before each test.
beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => {
  mockColorMode = 'light';
  mockVariant = 'floating';
  mockSetColorMode.mockClear();
});

// Written out here and not read from the labels of the app: a wrong or an empty label is a failure of this test, not a match with itself.
const NAMES = {
  de: {
    language: 'Zu Englisch wechseln (EN)',
    mode: {
      light: 'Farbschema: Hell, wechselt zu Dunkel',
      dark: 'Farbschema: Dunkel, wechselt zu Automatisch',
      auto: 'Farbschema: Automatisch (Systemeinstellung), wechselt zu Hell',
    },
  },
  en: {
    language: 'Switch to German (DE)',
    mode: {
      light: 'Color scheme: light, switches to dark',
      dark: 'Color scheme: dark, switches to automatic',
      auto: 'Color scheme: automatic (system setting), switches to light',
    },
  },
} as const;
const MODES = ['light', 'dark', 'auto'] as const;
const LANGUAGES = ['de', 'en'] as const;

const inLanguage = async (lng: 'de' | 'en') => {
  const instance = i18next.createInstance();
  await instance.use(initReactI18next).init({
    lng,
    fallbackLng: 'de',
    supportedLngs: ['de', 'en'],
    resources: uiResources,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return instance;
};

const tree = (instance: Awaited<ReturnType<typeof inLanguage>>) => (
  <I18nextProvider i18n={instance}>
    <MemoryRouter>
      <Header />
    </MemoryRouter>
  </I18nextProvider>
);
const draw = async (lng: 'de' | 'en') => {
  const instance = await inLanguage(lng);
  return { instance, ...render(tree(instance)) };
};
const pill = (container: HTMLElement) => container.querySelector('.header-utility') as HTMLElement;

describe('the pill of the header: language and colour scheme', () => {
  it('is one group of exactly two buttons, and the switch of the wide header (track, thumb, icon font) is not drawn', async () => {
    const { container } = await draw('de');
    expect(container.querySelectorAll('.header-utility')).toHaveLength(1);
    expect(within(pill(container)).getAllByRole('button')).toHaveLength(2);
    expect(container.querySelector('.toggle-track, .toggle-thumb')).toBeNull();
    expect(container.querySelector('.dark-mode-toggle i')).toBeNull();
    expect(container.querySelectorAll('.dark-mode-toggle .toggle-icon')).toHaveLength(1);
  });

  it.each(LANGUAGES)('names both controls in %s, each with a name of its own', async (lng) => {
    const names = new Set<string>([NAMES[lng].language]);
    for (const mode of MODES) {
      mockColorMode = mode;
      const { container, unmount } = await draw(lng);
      const group = within(pill(container));
      expect(group.getByRole('button', { name: NAMES[lng].language })).toHaveAttribute('data-testid', 'language-toggle');
      expect(group.getByRole('button', { name: NAMES[lng].mode[mode] })).toHaveClass('dark-mode-toggle');
      names.add(NAMES[lng].mode[mode]);
      unmount();
    }
    expect(names.size).toBe(4); // four different names: the language, and the three states of the colour scheme
  });

  // A title that repeats the name is a second source of the same words: NVDA says the new name twice each time it changes (observed, Chrome 158,
  // NVDA 2026.3: "Farbschema: Hell, wechselt zu Dunkel" two times on every press), and once without the title. So the name is the aria-label alone.
  it.each(LANGUAGES)('names each button by its aria-label alone, with no title that would repeat it, in %s', async (lng) => {
    for (const mode of MODES) {
      mockColorMode = mode;
      const { container, unmount } = await draw(lng);
      expect(container.querySelector('.lang-toggle')).toHaveAttribute('aria-label', NAMES[lng].language);
      expect(container.querySelector('.lang-toggle')).not.toHaveAttribute('title');
      expect(container.querySelector('.dark-mode-toggle')).toHaveAttribute('aria-label', NAMES[lng].mode[mode]);
      expect(container.querySelector('.dark-mode-toggle')).not.toHaveAttribute('title');
      unmount();
    }
  });

  it.each([['de', 'EN'], ['en', 'DE']] as const)('shows the code of the language it switches to, and that code is in the name (label in name, WCAG 2.5.3): %s page', async (lng, code) => {
    const { container } = await draw(lng);
    const button = container.querySelector('.lang-toggle') as HTMLElement;
    expect(button).toHaveTextContent(new RegExp(`^${code}$`));
    expect(button).toHaveAccessibleName(new RegExp(`\\b${code}\\b`));
  });

  it('hides the flag from screen readers: it is decoration (aria-hidden), it keeps the alt text that every image of the site has, and the name does not take it', async () => {
    const { container } = await draw('de');
    const flag = container.querySelector('.lang-flag');
    expect(flag).not.toBeNull();
    expect(flag).toHaveAttribute('aria-hidden', 'true');
    expect(flag).toHaveAttribute('alt', 'English');
    expect(within(pill(container)).queryByRole('img')).toBeNull();
    expect(container.querySelector('.lang-toggle')).toHaveAccessibleName('Zu Englisch wechseln (EN)');
  });

  it.each([['de', '/flags/en.svg'], ['en', '/flags/de.svg']] as const)('keeps the flag of the language that the button switches to, as before: %s page', async (lng, src) => {
    const { container } = await draw(lng);
    expect(container.querySelector('.lang-flag')).toHaveAttribute('src', src);
  });

  it('keeps the behaviour: the language button switches the language, the colour scheme button moves on to the next of the three, and neither does the work of the other', async () => {
    const { container, instance, rerender } = await draw('de');
    const colour = () => container.querySelector('.dark-mode-toggle') as HTMLElement;

    // Colour scheme: light, dark, auto, light is the way round, and the language does not move.
    for (const [from, to] of [['light', 'dark'], ['dark', 'auto'], ['auto', 'light']] as const) {
      mockColorMode = from;
      rerender(tree(instance)); // the button is drawn for the mode that is set
      fireEvent.click(colour());
      expect(mockSetColorMode).toHaveBeenLastCalledWith(to);
    }
    expect(mockSetColorMode).toHaveBeenCalledTimes(3);
    expect(instance.language).toBe('de');

    // Language: German to English and back, and the colour scheme does not move.
    mockSetColorMode.mockClear();
    await act(async () => { fireEvent.click(container.querySelector('.lang-toggle') as HTMLElement); });
    expect(instance.language).toBe('en');
    expect(within(pill(container)).getByRole('button', { name: NAMES.en.language })).toBeInTheDocument();
    await act(async () => { fireEvent.click(container.querySelector('.lang-toggle') as HTMLElement); });
    expect(instance.language).toBe('de');
    expect(within(pill(container)).getByRole('button', { name: NAMES.de.language })).toBeInTheDocument();
    expect(mockSetColorMode).not.toHaveBeenCalled();
  });

  it.each(['classic', 'floating', 'minimal'])('is one pill in the %s header', async (variant) => {
    mockVariant = variant;
    const { container } = await draw('de');
    expect(container.querySelectorAll('.header-utility .lang-toggle')).toHaveLength(1);
    expect(container.querySelectorAll('.header-utility .dark-mode-toggle')).toHaveLength(1);
  });
});
