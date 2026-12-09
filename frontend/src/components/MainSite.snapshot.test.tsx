/**
 * The page the visitor gets, with the sections stubbed: which sections, in which order, with which content, id and wrapper,
 * for the block orders and feature flags a site can have. The regression net of moving MainSite's logic into the PageRenderer
 * (#34c): the snapshot file was written against MainSite as it was before, and the move leaves it untouched. The markup of
 * the sections themselves is the business of sections.snapshot.test.tsx.
 */
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MainSite from './MainSite';

let mockContent: any;
let mockFlags: Record<string, boolean>;
jest.mock('../context/ContentContext', () => ({ useContent: () => mockContent }));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getFeatureEnabled: (key: string, fallback: boolean) => (key in mockFlags ? mockFlags[key] : fallback),
  }),
}));
jest.mock('./Header', () => {
  const React = require('react');
  return { __esModule: true, default: () => React.createElement('header', { 'data-testid': 'header' }) };
});
jest.mock('./Footer', () => {
  const React = require('react');
  return { __esModule: true, default: () => React.createElement('footer', { 'data-testid': 'footer' }) };
});
jest.mock('../sections/SectionRenderer', () => {
  const React = require('react');
  // Only the two sections with a status line read `loading`; the others ignore it, so the stub shows it for those only.
  const readsLoading = ['services', 'portfolio'];
  return {
    SectionRenderer: (props: any) =>
      React.createElement('section', {
        id: props.anchor,
        'data-type': props.type,
        'data-variant': props.variant,
        'data-loading': readsLoading.includes(props.type) ? String(Boolean(props.loading)) : undefined,
        'data-content': JSON.stringify(props.content),
      }),
  };
});

const block = (id: string, enabled = true) => ({ id, enabled });
const ORDER = ['hero', 'about', 'services', 'portfolio', 'blog', 'contact'].map((id) => block(id));
const CUSTOM = [
  { id: 'team', title: 'Team', template: 'text', text: 'Ein Text' },
  { id: 'karten', title: 'Karten', template: 'cards', cards: [{ title: 'A', text: 'a' }] },
];

const CASES: Record<string, { blockOrder?: unknown; flags?: Record<string, boolean>; isLoading?: boolean }> = {
  'the default order with everything on': { blockOrder: ORDER },
  'a custom order with custom sections and a disabled block': {
    blockOrder: [block('hero'), block('about'), block('team'), block('services', false), block('karten'), block('portfolio'), block('blog'), block('contact')],
  },
  'the hero in the middle neither wraps nor counts': { blockOrder: [block('about'), block('hero'), block('services'), block('contact')] },
  'a block switched off by its feature flag still takes its place in the alternation': {
    blockOrder: ORDER,
    flags: { 'feature.portfolio.enabled': false },
  },
  'both feature flags off': { blockOrder: ORDER, flags: { 'feature.portfolio.enabled': false, 'feature.blog.enabled': false } },
  'an empty block order falls back to the default order': { blockOrder: [] },
  'while the content loads': { blockOrder: ORDER, isLoading: true },
};

test.each(Object.entries(CASES))('%s', (_name, { blockOrder, flags, isLoading }) => {
  mockFlags = flags ?? {};
  mockContent = {
    hero: { title: 'Hallo' },
    about: { sectionTitle: 'Über uns' },
    services: { sectionTitle: 'Leistungen', items: [] },
    portfolio: { sectionTitle: 'Portfolio', slides: [] },
    blog: { sectionTitle: 'Blog', posts: [] },
    contact: { sectionTitle: 'Kontakt' },
    blockOrder,
    customSections: CUSTOM,
    isLoading,
  };
  const { container } = render(<MemoryRouter><MainSite /></MemoryRouter>);
  expect(container).toMatchSnapshot();
});
