/**
 * A1 lang marks — Portfolio:
 *   1. No lang on section title when sectionTitle is in uiLang
 *   2. lang on section title when sectionTitle is translated
 *   3. No lang on slide div when slide title is in uiLang
 *   4. lang on slide div when slide title is translated
 */
import React from 'react';
import { render } from '@testing-library/react';
import Portfolio from './Portfolio';

let mockLangOf = (_path: string) => 'de';

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({ langOf: (path: string) => mockLangOf(path) }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fb?: string) => fb ?? key, i18n: { resolvedLanguage: 'de', language: 'de' } }),
}));

const content = {
  sectionTitle: 'Portfolio',
  slides: [
    { title: 'Project Alpha', subtitle: 'Web Design', bg: '/img1.jpg', tag: 'Design' },
    { title: 'Projet Beta', subtitle: 'Application Web', bg: '/img2.jpg', tag: 'Dev' },
  ],
};

function renderPortfolio() {
  return render(<Portfolio content={content} variant="default" />);
}

test('no lang on section title when sectionTitle lang matches uiLang', () => {
  mockLangOf = () => 'de';
  const { container } = renderPortfolio();
  const h2 = container.querySelector('h2.section-title');
  expect(h2).not.toHaveAttribute('lang');
});

test('lang on section title when sectionTitle is translated', () => {
  mockLangOf = (path) => path === 'content.portfolio.sectionTitle' ? 'en' : 'de';
  const { container } = renderPortfolio();
  const h2 = container.querySelector('h2.section-title');
  expect(h2).toHaveAttribute('lang', 'en');
});

test('no lang on slide div when slide title lang matches uiLang', () => {
  mockLangOf = () => 'de';
  const { container } = renderPortfolio();
  const slides = container.querySelectorAll('[role="img"]');
  slides.forEach((slide) => expect(slide).not.toHaveAttribute('lang'));
});

test('lang on slide div when slide title is translated', () => {
  mockLangOf = (path) => path.includes('slides.1.title') ? 'fr' : 'de';
  const { container } = renderPortfolio();
  const slides = container.querySelectorAll('[role="img"]');
  expect(slides[0]).not.toHaveAttribute('lang');
  expect(slides[1]).toHaveAttribute('lang', 'fr');
});
