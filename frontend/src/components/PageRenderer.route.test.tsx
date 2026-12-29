/**
 * The public route `/:slug` (issue 131): the published sections of the page, drawn the way the site draws its own, between header
 * and footer. The page's content is German whatever the UI language, so its language marks must not come from the Settings.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { uiResources } from '../i18nUi';
import { ContentContext } from '../context/ContentContext';
import { usePage, type PageState } from '../sections/usePage';
import PublicPage from './PageRenderer';

jest.mock('../sections/usePage', () => ({ usePage: jest.fn() }));
jest.mock('./Header', () => ({ __esModule: true, default: () => <header data-testid="header" /> }));
jest.mock('./Footer', () => ({ __esModule: true, default: () => <footer data-testid="footer" /> }));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getFeatureEnabled: (_key: string, fallback: boolean) => fallback,
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_category: string, _key: string, fallback: unknown) => fallback,
  }),
}));

const english = i18next.createInstance();
english.init({ lng: 'en', resources: uiResources, interpolation: { escapeValue: false } });

const section = (type: string, content: object) => ({ id: type, type, variant: 'default', visible: true, anchor: type, content }) as any;
const ready = (...sections: any[]): PageState => ({ status: 'ready', page: { slug: 'angebot', title: 'Unser Angebot', type: 'STANDARD', sections } });

const HERO = section('hero', { title: 'Willkommen', subtitle: 'Schön, dass Sie da sind', buttons: { primary: { label: 'Kontakt', href: '#contact' } } });
const ABOUT = section('about', { sectionTitle: 'Über uns', heading: 'Wir bauen Dinge', paragraphs: ['Seit 2010.'], stats: [] });
const PORTFOLIO = section('portfolio', { sectionTitle: 'Projekte', slides: [{ title: 'Neubau', subtitle: 'Berlin', tag: 'Bau', bg: '' }] });
const BLOG = section('blog', { sectionTitle: 'Aktuelles', readMoreLabel: 'Weiterlesen' });

function renderAt(state: PageState, { content = {}, inEnglish = false }: { content?: object; inEnglish?: boolean } = {}) {
  (usePage as jest.Mock).mockReturnValue(state);
  const page = (
    <ContentContext.Provider value={content as any}>
      <MemoryRouter initialEntries={['/angebot']}>
        <Routes>
          <Route path="/:slug" element={<PublicPage />} />
        </Routes>
      </MemoryRouter>
    </ContentContext.Provider>
  );
  return render(inEnglish ? <I18nextProvider i18n={english}>{page}</I18nextProvider> : page);
}

/** The language a screen reader takes for the element. */
const langAt = (element: Element | null) => element!.closest('[lang]')?.getAttribute('lang');

describe('the public page at /:slug', () => {
  it('draws the published sections of its slug between header and footer', () => {
    renderAt(ready(HERO, ABOUT));

    expect(usePage).toHaveBeenCalledWith('angebot');
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { name: 'Willkommen' }));
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { name: 'Über uns' }));
    expect(screen.getByTestId('header')).toBeInTheDocument();
    expect(screen.getByTestId('footer')).toBeInTheDocument();
  });

  it('leaves the one h1 to the hero', () => {
    renderAt(ready(HERO, ABOUT));

    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Willkommen']);
  });

  it('names a page whose sections bring no h1 by its title, for screen readers only', () => {
    renderAt(ready(ABOUT));

    const title = screen.getByRole('heading', { level: 1, name: 'Unser Angebot' });
    expect(title).toHaveClass('sr-only');
  });

  it('shows the title of a page that has nothing to draw', () => {
    renderAt(ready({ ...ABOUT, visible: false }));

    expect(screen.getByRole('heading', { level: 1, name: 'Unser Angebot' })).not.toHaveClass('sr-only');
  });

  // The header is fixed. A hero is made to lie under it; anything else would start behind it.
  it('starts below the header unless a hero is the first thing drawn', () => {
    renderAt(ready(ABOUT, HERO));
    expect(screen.getByRole('main')).toHaveClass('public-page--below-header');
  });

  it('leaves a hero that comes first under the header, also behind a hidden section', () => {
    renderAt(ready({ ...ABOUT, visible: false }, HERO));
    expect(screen.getByRole('main')).not.toHaveClass('public-page--below-header');
  });

  it('marks the content of the page as German in an English UI, whatever the Settings have translated', () => {
    // The Settings have English texts for the same paths: they are not what the page shows.
    const content = {
      langOf: (path: string) => (/^content\.(hero|about|portfolio|blog\.posts\.0)\b/.test(path) ? 'en' : 'de'),
      blog: { posts: [{ title: 'Our first post', excerpt: 'Hello.', date: '2026-01-01', author: 'A', image: '/a.jpg' }] },
    };
    const { container } = renderAt(ready(HERO, ABOUT, PORTFOLIO, BLOG), { content, inEnglish: true });

    for (const germanText of ['Willkommen', 'Schön, dass Sie da sind', 'Über uns', 'Seit 2010.', 'Neubau', 'Aktuelles']) {
      expect([germanText, langAt(screen.getByText(germanText))]).toEqual([germanText, 'de']);
    }
    // What is English stays English: the labels that ship with the app, and the posts the Settings have translated.
    expect(langAt(container.querySelector('.scroll-down'))).toBe('en');
    expect(Array.from(container.querySelectorAll('.slider-btn')).map(langAt)).toEqual(['en', 'en']);
    expect(langAt(container.querySelector('.slider-dots'))).toBe('en');
    // A dot is named by its slide, which is the page's.
    expect(langAt(container.querySelector('.slider-dot'))).toBe('de');
    expect(langAt(screen.getByText('Our first post'))).toBe('en');
    expect(langAt(screen.getByAltText('Our first post'))).toBe('en');
    expect(langAt(screen.getByText('Hello.'))).toBe('en');
  });

  it('names a page whose hero has had its title cleared', () => {
    renderAt(ready({ ...HERO, content: { ...HERO.content, title: ' ' } }, ABOUT));

    expect(screen.getByRole('heading', { level: 1, name: 'Unser Angebot' })).toHaveClass('sr-only');
  });

  it('says that a page does not exist, in German also in an English UI', () => {
    renderAt({ status: 'missing' }, { inEnglish: true });

    expect(langAt(screen.getByRole('heading', { name: '404 – Seite nicht gefunden' }))).toBe('de');
  });

  it('tells a page that could not be loaded from one that does not exist, and keeps the error’s own words for the console', () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    renderAt({ status: 'error', message: 'Failed to fetch' }, { inEnglish: true });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Die Seite konnte nicht geladen werden. Bitte versuchen Sie es später erneut.');
    expect(langAt(alert)).toBe('de');
    expect(screen.queryByText(/Failed to fetch|404/)).not.toBeInTheDocument();
    expect(logged).toHaveBeenCalledWith('Failed to fetch');
    logged.mockRestore();
  });
});
