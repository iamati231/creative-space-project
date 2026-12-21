/**
 * What every section type renders, per variant, for a filled and an empty content: the regression net of the props
 * refactor (#34b). The snapshot file was written against the components as they were before the refactor, which read their
 * content from the ContentContext; the refactor changes only `renderSection` below, and the snapshots stay as they are.
 */
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SectionRenderer, SectionRendererProps } from './SectionRenderer';

// `undefined` lets the blog section's data hook see the context's own default: no posts.
let mockContent: any;
jest.mock('../context/ContentContext', () => {
  const actual = jest.requireActual('../context/ContentContext');
  return { ...actual, useContent: () => mockContent ?? actual.useContent() };
});
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_group: string, _key: string, fallback: string) => fallback,
    getFeatureEnabled: (_key: string, fallback: boolean) => fallback,
  }),
}));
jest.mock('../services/api', () => ({ __esModule: true, default: {}, submitContact: jest.fn() }));

type Case = { type: string; variant: string; label: 'filled' | 'empty'; anchor: string; content: Record<string, any> };

const POSTS = [
  {
    title: 'Erster Post',
    excerpt: 'Ein kurzer Auszug',
    content: 'Der ganze Text des ersten Beitrags in einigen Worten',
    image: '/img/post-1.jpg',
    date: '2026-01-01',
    author: 'Ada',
  },
  { title: 'Zweiter Post', excerpt: 'Noch ein Auszug', date: '2026-02-02', author: 'Bob' },
];

const HERO = {
  title: 'Hallo Welt',
  subtitle: 'Wir bauen Webseiten',
  buttons: { primary: { label: 'Kontakt', href: '#contact' }, secondary: { label: 'Arbeiten', href: '#portfolio' } },
};
const HERO_PICTURE = { src: '/img/hero.jpg', alt: 'Das Büro' };

const FILLED: Record<string, { variant: string; anchor: string; content: Record<string, any> }[]> = {
  hero: [
    { variant: 'default', anchor: 'hero', content: HERO },
    { variant: 'split', anchor: 'hero-split', content: { ...HERO, image: HERO_PICTURE, imagePosition: 'left' } },
    { variant: 'editorial', anchor: 'hero-editorial', content: { ...HERO, image: HERO_PICTURE } },
    { variant: 'bento', anchor: 'hero-bento', content: { ...HERO, image: HERO_PICTURE } },
  ],
  about: [
    {
      variant: 'default',
      anchor: 'about',
      content: {
        sectionTitle: 'Über uns',
        heading: 'Wer wir sind',
        badge: 'Seit 2010',
        paragraphs: ['Erster Absatz', 'Zweiter Absatz'],
        stats: [{ value: '120+', label: 'Projekte' }, { value: '15', label: 'Jahre' }],
        button: { label: 'Mehr', href: '#contact' },
        image: { src: '/img/about.jpg', alt: 'Das Team' },
      },
    },
    {
      variant: 'editorial',
      anchor: 'about-editorial',
      content: {
        sectionTitle: 'Über uns',
        heading: 'Wer wir sind',
        paragraphs: ['Erster Absatz', 'Zweiter Absatz'],
        stats: [{ value: '120+', label: 'Projekte' }, { value: '15', label: 'Jahre' }],
        button: { label: 'Mehr', href: '#contact' },
      },
    },
    {
      variant: 'statistics',
      anchor: 'about-statistics',
      content: {
        sectionTitle: 'Über uns',
        heading: 'In Zahlen',
        stats: [{ value: '120+', label: 'Projekte' }, { value: '15', label: 'Jahre' }, { value: '98%', label: 'Zufrieden' }],
        paragraphs: ['Wir sind stolz auf unsere Bilanz.'],
      },
    },
  ],
  services: [
    {
      variant: 'default',
      anchor: 'services',
      content: {
        sectionTitle: 'Leistungen',
        items: [
          { icon: 'fas fa-globe', title: 'Webdesign', text: 'Wir bauen Seiten', delay: 100 },
          { icon: 'fas fa-code', title: 'Entwicklung', text: 'Wir bauen Software' },
        ],
      },
    },
    {
      variant: 'bento',
      anchor: 'services-bento',
      content: {
        sectionTitle: 'Leistungen',
        items: [
          { icon: 'fas fa-globe', title: 'Webdesign', text: 'Wir bauen Seiten', delay: 100 },
          { icon: 'fas fa-code', title: 'Entwicklung', text: 'Wir bauen Software' },
          { icon: 'fas fa-paint-brush', title: 'Design', text: 'Wir gestalten Marken' },
        ],
      },
    },
    {
      variant: 'list',
      anchor: 'services-list',
      content: {
        sectionTitle: 'Leistungen',
        items: [
          { icon: 'fas fa-globe', title: 'Webdesign', text: 'Wir bauen Seiten' },
          { icon: 'fas fa-code', title: 'Entwicklung', text: 'Wir bauen Software' },
        ],
      },
    },
    {
      variant: 'split',
      anchor: 'services-split',
      content: {
        sectionTitle: 'Leistungen',
        items: [
          { icon: 'fas fa-globe', title: 'Webdesign', text: 'Wir bauen Seiten' },
          { icon: 'fas fa-code', title: 'Entwicklung', text: 'Wir bauen Software' },
        ],
      },
    },
  ],
  portfolio: [
    {
      variant: 'default',
      anchor: 'portfolio',
      content: {
        sectionTitle: 'Portfolio',
        slides: [
          { title: 'Projekt Alpha', subtitle: 'Webdesign', bg: '/img/1.jpg', tag: 'Design' },
          { title: '', subtitle: 'Mobile App', bg: '/img/2.jpg', tag: 'Dev' },
        ],
      },
    },
  ],
  blog: [
    { variant: 'default', anchor: 'blog', content: { sectionTitle: 'Blog', readMoreLabel: 'Weiterlesen' } },
    { variant: 'magazine', anchor: 'blog-magazine', content: { sectionTitle: 'Blog', readMoreLabel: 'Weiterlesen' } },
    { variant: 'featured', anchor: 'blog-featured', content: { sectionTitle: 'Blog', readMoreLabel: 'Weiterlesen' } },
  ],
  contact: [
    {
      variant: 'default',
      anchor: 'contact',
      content: {
        sectionTitle: 'Kontakt',
        heading: 'Lass uns reden',
        subtext: 'Wir melden uns schnell',
        info: { address: 'Musterstraße 1', phone: '+49 123 456', email: 'info@example.org' },
        socials: [{ icon: 'fab fa-linkedin-in', href: 'https://example.org/in' }, { icon: 'fab fa-twitter', href: '#', label: 'Unser Blog' }],
        form: {
          namePlaceholder: 'Name',
          emailPlaceholder: 'E-Mail',
          subjectPlaceholder: 'Betreff',
          messagePlaceholder: 'Nachricht',
          dropzoneText: 'Dateien hierher ziehen',
          dropzoneDragging: 'Jetzt loslassen',
          dropzoneHint: 'Bis zu 5 Dateien',
          uploadLabel: 'Anhänge',
          submitLabel: 'Senden',
          sendingLabel: 'Sende …',
          successMsg: 'Danke!',
        },
      },
    },
    {
      variant: 'minimal',
      anchor: 'contact-minimal',
      content: {
        sectionTitle: 'Kontakt',
        heading: 'So erreichen Sie uns',
        subtext: 'Wir melden uns schnell',
        info: { address: 'Musterstraße 1', phone: '+49 123 456', email: 'info@example.org' },
        socials: [{ icon: 'fab fa-linkedin-in', href: 'https://example.org/in' }],
      },
    },
    {
      variant: 'full-width',
      anchor: 'contact-fw',
      content: {
        sectionTitle: 'Schreib uns',
        form: {
          namePlaceholder: 'Name',
          emailPlaceholder: 'E-Mail',
          subjectPlaceholder: 'Betreff',
          messagePlaceholder: 'Nachricht',
          submitLabel: 'Senden',
          sendingLabel: 'Sende …',
          successMsg: 'Danke!',
        },
      },
    },
  ],
  custom: [
    {
      variant: 'text',
      anchor: 'mein-abschnitt',
      content: { title: 'Mein Abschnitt', heading: 'Eine Überschrift', text: 'Ein Text', button: { label: 'Los', href: '#contact' } },
    },
    {
      variant: 'cards',
      anchor: 'meine-karten',
      content: {
        title: 'Meine Karten',
        heading: 'Karten',
        cards: [{ title: 'Eins', text: 'Erste Karte', image: '/img/card.jpg' }, { title: 'Zwei', text: 'Zweite Karte' }],
      },
    },
  ],
  'blog-post': [{ variant: 'default', anchor: 'post', content: POSTS[0] }],
  gallery: [{ variant: 'default', anchor: 'gallery', content: { sectionTitle: 'Galerie' } }],
  'rich-text': [{ variant: 'default', anchor: 'rich-text', content: { sectionTitle: 'Text', content: 'Inhalt folgt.' } }],
  cta: [{ variant: 'default', anchor: 'cta', content: { sectionTitle: 'Jetzt starten', heading: 'Bereit?', text: 'Nehmen Sie Kontakt auf.' } }],
  timeline: [{ variant: 'default', anchor: 'timeline', content: { sectionTitle: 'Geschichte', items: [{ title: '2010', text: 'Gründung' }] } }],
  testimonials: [{ variant: 'default', anchor: 'testimonials', content: { sectionTitle: 'Stimmen', items: [{ text: 'Toller Service', author: 'Anna M.' }] } }],
  faq: [{ variant: 'default', anchor: 'faq', content: { sectionTitle: 'FAQ', items: [{ question: 'Wie?', answer: 'So.' }] } }],
};

const CASES: Case[] = Object.entries(FILLED).flatMap(([type, filled]) => [
  ...filled.map((f) => ({ type, ...f, label: 'filled' as const })),
  // The empty content of every variant: what the components show when a page carries no content at all.
  ...Array.from(new Set(filled.map((f) => f.variant))).map((variant) => ({
    type,
    variant,
    label: 'empty' as const,
    anchor: filled.find((f) => f.variant === variant)!.anchor,
    content: {},
  })),
]);

// The content reaches a component only through the section's own props. The ContentContext stays empty, so a component
// that still read it would render the empty state and fail its snapshot; only the posts of the blog are the data hook's.
function renderSection({ type, variant, label, anchor, content }: Case) {
  mockContent = type === 'blog' && label === 'filled' ? { blog: { posts: POSTS } } : undefined;
  const props = { type, variant, anchor, content } as SectionRendererProps;
  const { container } = render(<MemoryRouter><SectionRenderer {...props} /></MemoryRouter>);
  return type === 'blog-post' ? container.querySelector('article') : container;
}

test.each(CASES.map((c) => [`${c.type}/${c.variant} ${c.label}`, c] as const))('%s', (_name, c) => {
  expect(renderSection(c)).toMatchSnapshot();
});
