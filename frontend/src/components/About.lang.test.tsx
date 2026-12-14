/**
 * A1 lang marks — About:
 *   1. No lang on any element when all content is in uiLang
 *   2. lang on h2/h3/p/stat-label/badge/button when translated
 */
import React from 'react';
import { render } from '@testing-library/react';
import About from './About';

let mockLangOf = (_path: string) => 'de';

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({ langOf: (path: string) => mockLangOf(path) }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { resolvedLanguage: 'de', language: 'de' } }),
}));
jest.mock('./ResponsiveImage', () => ({ src, alt }: any) => <img src={src} alt={alt} />);

const content = {
  sectionTitle: 'Über uns',
  heading: 'Wir sind kreativ',
  paragraphs: ['Erster Absatz.', 'Zweiter Absatz.'],
  stats: [{ value: '10+', label: 'Jahre Erfahrung' }, { value: '50+', label: 'Projekte' }],
  badge: 'Top-Agentur',
  button: { href: '#contact', label: 'Kontakt aufnehmen' },
  image: { src: '/img/about.jpg', alt: 'Team' },
};

function renderAbout() {
  return render(<About content={content} variant="default" />);
}

test('no lang attributes when all content matches uiLang', () => {
  mockLangOf = () => 'de';
  const { container } = renderAbout();
  expect(container.querySelectorAll('[lang]')).toHaveLength(0);
});

test('lang on h2 when sectionTitle is translated', () => {
  mockLangOf = (path) => path === 'content.about.sectionTitle' ? 'en' : 'de';
  const { container } = renderAbout();
  expect(container.querySelector('h2')).toHaveAttribute('lang', 'en');
});

test('lang on h3 when heading is translated', () => {
  mockLangOf = (path) => path === 'content.about.heading' ? 'en' : 'de';
  const { container } = renderAbout();
  expect(container.querySelector('h3')).toHaveAttribute('lang', 'en');
});

test('lang on paragraph when translated', () => {
  mockLangOf = (path) => path === 'content.about.paragraphs.1' ? 'fr' : 'de';
  const { container } = renderAbout();
  const paras = container.querySelectorAll('p');
  expect(paras[0]).not.toHaveAttribute('lang');
  expect(paras[1]).toHaveAttribute('lang', 'fr');
});

test('lang on stat label when translated', () => {
  mockLangOf = (path) => path === 'content.about.stats.0.label' ? 'en' : 'de';
  const { container } = renderAbout();
  const labels = container.querySelectorAll('.stat-label');
  expect(labels[0]).toHaveAttribute('lang', 'en');
  expect(labels[1]).not.toHaveAttribute('lang');
});

test('lang on badge when translated', () => {
  mockLangOf = (path) => path === 'content.about.badge' ? 'en' : 'de';
  const { container } = renderAbout();
  expect(container.querySelector('.about-badge')).toHaveAttribute('lang', 'en');
});

test('lang on button when translated', () => {
  mockLangOf = (path) => path === 'content.about.button.label' ? 'en' : 'de';
  const { container } = renderAbout();
  expect(container.querySelector('a.btn')).toHaveAttribute('lang', 'en');
});
