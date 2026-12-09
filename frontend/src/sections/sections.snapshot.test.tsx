/**
 * What every section type renders, per variant, for a filled and an empty content: the regression net of the props
 * refactor (#34b). The snapshot file was written against the components as they were before the refactor, which read their
 * content from the ContentContext; the refactor changes only `renderSection` below, and the snapshots stay as they are.
 */
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Hero from '../components/Hero';
import About from '../components/About';
import Services from '../components/Services';
import Portfolio from '../components/Portfolio';
import Blog from '../components/Blog';
import Contact from '../components/Contact';
import CustomSection from '../components/CustomSection';
import BlogDetailPage from '../components/BlogDetailPage';

// `undefined` lets the component see the context's own default: the content the provider builds from empty Settings.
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

const FILLED: Record<string, { variant: string; anchor: string; content: Record<string, any> }[]> = {
  hero: [
    {
      variant: 'default',
      anchor: 'hero',
      content: {
        title: 'Hallo Welt',
        subtitle: 'Wir bauen Webseiten',
        buttons: { primary: { label: 'Kontakt', href: '#contact' }, secondary: { label: 'Arbeiten', href: '#portfolio' } },
      },
    },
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
  blog: [{ variant: 'default', anchor: 'blog', content: { sectionTitle: 'Blog', readMoreLabel: 'Weiterlesen' } }],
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
};

const CASES: Case[] = Object.entries(FILLED).flatMap(([type, filled]) => [
  ...filled.map((f) => ({ type, ...f, label: 'filled' as const })),
  // The empty content of every variant: what the components show when a page carries no content at all.
  ...[...new Set(filled.map((f) => f.variant))].map((variant) => ({
    type,
    variant,
    label: 'empty' as const,
    anchor: filled.find((f) => f.variant === variant)!.anchor,
    content: {},
  })),
]);

// The "before" way of putting a content in front of a component: through the context.
function renderSection({ type, variant, label, anchor, content }: Case) {
  const filled = label === 'filled';
  mockContent = undefined;
  switch (type) {
    case 'custom':
      return render(<CustomSection section={{ id: anchor, template: variant, title: '', ...content } as any} />).container;
    case 'blog':
      mockContent = filled ? { blog: { ...content, posts: POSTS } } : undefined;
      return render(<MemoryRouter><Blog /></MemoryRouter>).container;
    case 'blog-post': {
      mockContent = { blog: { posts: [content] } };
      const slug = content.title ? 'erster-post' : 'post-0';
      const { container } = render(
        <MemoryRouter initialEntries={[`/blog/${slug}`]}>
          <Routes><Route path="/blog/:slug" element={<BlogDetailPage />} /></Routes>
        </MemoryRouter>,
      );
      return container.querySelector('article');
    }
    default: {
      mockContent = filled ? { [type]: content } : undefined;
      const Component = { hero: Hero, about: About, services: Services, portfolio: Portfolio, contact: Contact }[type as 'hero'];
      return render(<Component />).container;
    }
  }
}

test.each(CASES.map((c) => [`${c.type}/${c.variant} ${c.label}`, c] as const))('%s', (_name, c) => {
  expect(renderSection(c)).toMatchSnapshot();
});
