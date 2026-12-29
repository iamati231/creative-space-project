/**
 * Every way a page reaches the screen draws what is stored inert (#34c): the site (Settings -> settingsToPage ->
 * PageRenderer, live), the mirror (pages API -> usePage -> PageRenderer, live) and the editor's preview (PageRenderer in
 * preview mode). The sections are the real ones; what is under test is the way around them. Stored content is not trusted at
 * render time: a script, data or vbscript URL that got into a page, a revision or the Settings by whatever route must not
 * end up in an attribute a browser follows, and a valid value must still arrive. The sections themselves are covered
 * one by one in components/urlSafety.test.tsx.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PageRenderer } from './PageRenderer';
import MainSite from '../components/MainSite';
import MirrorPage from '../components/MirrorPage';
import api from '../services/api';
import type { PageModel } from './types';

let mockContent: any;
jest.mock('../context/ContentContext', () => ({ useContent: () => mockContent }));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_group: string, _key: string, fallback: string) => fallback,
    getFeatureEnabled: (_key: string, fallback: boolean) => fallback,
  }),
}));
jest.mock('../services/api', () => ({ __esModule: true, default: { fetchPage: jest.fn() }, submitContact: jest.fn() }));
jest.mock('../components/Header', () => {
  const React = require('react');
  return { __esModule: true, default: () => React.createElement('header') };
});
jest.mock('../components/Footer', () => {
  const React = require('react');
  return { __esModule: true, default: () => React.createElement('footer') };
});

const SCRIPT = 'javascript:window.__xss=1';
const OBFUSCATED = '  JaVa\tScRiPt:window.__xss=1';
const DATA_HTML = 'data:text/html,<script>window.__xss=1</script>';
const VBSCRIPT = 'vbscript:msgbox(1)';
const VALID_SOCIAL = 'https://instagram.com/creativespace';

/** What a browser's URL parser keeps of a value: whitespace, control and invisible characters are dropped. */
function parsed(value: string): string {
  return Array.from(value)
    .filter((ch) => {
      const c = ch.codePointAt(0)!;
      return !(c <= 0x20 || (c >= 0x7f && c <= 0xa0) || (c >= 0x2000 && c <= 0x200f) || c === 0x2028 || c === 0x2029 || c === 0xfeff);
    })
    .join('')
    .toLowerCase();
}

/** What a browser would follow or fetch from this tree. */
function urlsIn(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll('*'))
    .flatMap((el) => ['href', 'src', 'srcset', 'poster', 'action', 'formaction', 'style'].map((name) => el.getAttribute(name)))
    .filter((value): value is string => Boolean(value))
    .map(parsed);
}

const section = (id: string, type: string, variant: string, content: Record<string, unknown>) =>
  ({ id, type, variant, visible: true, anchor: id, content }) as any;

// One section of every type that carries a URL, each with a value an attacker (or a careless edit) could have stored.
const SECTIONS = [
  section('hero', 'hero', 'default', {
    title: 'T',
    subtitle: 'S',
    buttons: { primary: { label: 'Kontakt aufnehmen', href: SCRIPT }, secondary: { label: 'Mehr sehen', href: OBFUSCATED } },
  }),
  section('about', 'about', 'default', {
    sectionTitle: 'Ueber uns',
    heading: 'H',
    button: { label: 'Weiter', href: VBSCRIPT },
    image: { src: DATA_HTML, alt: 'Team' },
  }),
  section('portfolio', 'portfolio', 'default', { sectionTitle: 'P', slides: [{ title: 'x', subtitle: 's', bg: DATA_HTML, tag: 't' }] }),
  section('blog', 'blog', 'default', { sectionTitle: 'B', readMoreLabel: 'Mehr lesen' }),
  section('contact', 'contact', 'default', {
    sectionTitle: 'K',
    socials: [
      { icon: 'fab fa-twitter', href: SCRIPT },
      { icon: 'fab fa-instagram', href: VALID_SOCIAL },
    ],
  }),
  section('karten', 'custom', 'cards', { title: 'C', cards: [{ title: 'Karte', text: 't', image: DATA_HTML }] }),
  section('text', 'custom', 'text', { title: 'C2', text: 't', button: { label: 'Los', href: VBSCRIPT } }),
];

// The blog section carries no posts: it reads the published ones itself (the Settings, until the cutover).
const POSTS = [{ title: 'Beitrag', excerpt: 'e', date: 'd', author: 'a', image: SCRIPT }];

const PAGE: PageModel = { slug: 'home', title: '', type: 'STANDARD', sections: SECTIONS };

// The same sections as the legacy Settings hold them: the built-ins by their type, the custom ones with their template.
const SETTINGS = {
  ...Object.fromEntries(SECTIONS.filter((s) => s.type !== 'custom').map((s) => [s.type, s.content])),
  customSections: SECTIONS.filter((s) => s.type === 'custom').map((s) => ({ id: s.id, template: s.variant, ...s.content })),
  blockOrder: SECTIONS.map((s) => ({ id: s.id, enabled: true })),
};

/** The page was drawn (so the check is not vacuous), what was hostile is inert, and the valid value arrived. */
function expectInert(container: HTMLElement) {
  expect(urlsIn(container).filter((url) => /(javascript|vbscript|data|blob|file):/.test(url))).toEqual([]);

  expect(screen.getByText('Kontakt aufnehmen').closest('a')).not.toHaveAttribute('href');
  expect(screen.getByText('Mehr sehen').closest('a')).not.toHaveAttribute('href');
  expect(screen.getByText('Weiter')).toHaveAttribute('href', '#');
  expect(screen.getByAltText('Team')).not.toHaveAttribute('src');
  expect(container.querySelector('.slide.active')?.getAttribute('style') ?? '').not.toContain('background-image');
  expect(screen.queryByAltText('Karte')).toBeNull();
  expect(screen.getByText('Los')).toHaveAttribute('href', '#contact');
  expect(screen.getByText('Beitrag')).toBeInTheDocument();
  expect(screen.queryByAltText('Beitrag')).toBeNull();
  expect(Array.from(container.querySelectorAll('.social-links a')).map((a) => a.getAttribute('href'))).toEqual([null, VALID_SOCIAL]);
}

describe('every way a page reaches the screen', () => {
  beforeEach(() => {
    mockContent = { blog: { posts: POSTS } };
    (api as any).fetchPage.mockReset();
  });

  it('the live page draws hostile stored values inert', () => {
    const { container } = render(
      <MemoryRouter>
        <PageRenderer mode="live" page={PAGE} />
      </MemoryRouter>,
    );
    expectInert(container);
  });

  it("the editor's preview draws them inert too", () => {
    const { container } = render(
      <MemoryRouter>
        <PageRenderer mode="preview" page={PAGE} />
      </MemoryRouter>,
    );
    expectInert(container);
  });

  it('the mirror draws a page from the pages API inert', async () => {
    (api as any).fetchPage.mockResolvedValue({ slug: 'home', title: '', type: 'STANDARD', content: SECTIONS });
    const { container } = render(
      <MemoryRouter>
        <MirrorPage slug="home" />
      </MemoryRouter>,
    );
    await screen.findByText('Kontakt aufnehmen');
    expectInert(container);
  });

  it('the site draws the Settings inert', () => {
    mockContent = { ...SETTINGS, blog: { ...SETTINGS.blog, posts: POSTS } };
    const { container } = render(
      <MemoryRouter>
        <MainSite />
      </MemoryRouter>,
    );
    expectInert(container);
  });
});
