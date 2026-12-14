/**
 * A1 lang marks — BlogDetailPage:
 *   1. No lang wrapper when post title lang matches uiLang
 *   2. lang wrapper when post title is translated into a different lang
 */
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BlogDetailPage from './BlogDetailPage';

let mockLangOf = (_path: string) => 'de';

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({
    langOf: (path: string) => mockLangOf(path),
    blog: {
      posts: [
        { title: 'Erster Post', excerpt: 'Hallo', date: '2026-01-01', author: 'A' },
        { title: 'Premier Article', excerpt: 'Bonjour', date: '2026-01-02', author: 'B' },
      ],
    },
  }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { resolvedLanguage: 'de', language: 'de' } }),
}));
jest.mock('./ResponsiveImage', () => ({ src, alt }: any) => <img src={src} alt={alt} />);
jest.mock('../sections/SectionRenderer', () => ({
  SectionRenderer: ({ content }: any) => <article>{content.title}</article>,
}));

function renderPage(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/blog/${slug}`]}>
      <Routes>
        <Route path="/blog/:slug" element={<BlogDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

test('no lang wrapper when post lang matches uiLang', () => {
  mockLangOf = () => 'de';
  const { container } = renderPage('erster-post');
  const wrapper = container.querySelector('[lang]');
  expect(wrapper).toBeNull();
});

test('lang wrapper when post title is translated', () => {
  mockLangOf = (path) => path.includes('posts.1.title') ? 'fr' : 'de';
  const { container } = renderPage('premier-article');
  const wrapper = container.querySelector('[lang]');
  expect(wrapper).not.toBeNull();
  expect(wrapper).toHaveAttribute('lang', 'fr');
});
