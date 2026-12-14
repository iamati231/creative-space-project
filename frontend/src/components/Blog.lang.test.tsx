/**
 * A1 lang marks — Blog list:
 *   1. No lang on any element when all content is in uiLang
 *   2. lang on h2 when sectionTitle is translated
 *   3. lang on h3/p/link when post content is translated
 *   4. readMoreLabel lang applied to all cards (single value)
 */
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Blog from './Blog';

let mockLangOf = (_path: string) => 'de';

const mockPosts = [
  { title: 'Erster Post', excerpt: 'Hallo Welt.', date: '2026-01-01', author: 'A', image: '' },
  { title: 'Premier Article', excerpt: 'Bonjour.', date: '2026-01-02', author: 'B', image: '' },
];

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({
    langOf: (path: string) => mockLangOf(path),
    blog: { posts: mockPosts },
    isLoading: false,
  }),
}));
jest.mock('../sections/useBlogPosts', () => ({
  useBlogPosts: () => ({ posts: mockPosts, loading: false }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { resolvedLanguage: 'de', language: 'de' } }),
}));
jest.mock('./ResponsiveImage', () => ({ src, alt }: any) => <img src={src} alt={alt} />);

const content = { sectionTitle: 'Blog', readMoreLabel: 'Weiterlesen' };

function renderBlog() {
  return render(
    <MemoryRouter>
      <Blog content={content} variant="default" />
    </MemoryRouter>
  );
}

test('no lang attributes when all content matches uiLang', () => {
  mockLangOf = () => 'de';
  const { container } = renderBlog();
  expect(container.querySelectorAll('[lang]')).toHaveLength(0);
});

test('lang on h2 when sectionTitle is translated', () => {
  mockLangOf = (path) => path === 'content.blog.sectionTitle' ? 'en' : 'de';
  const { container } = renderBlog();
  expect(container.querySelector('h2')).toHaveAttribute('lang', 'en');
});

test('lang on post h3 and excerpt when post is translated', () => {
  mockLangOf = (path) =>
    path === 'content.blog.posts.1.title' || path === 'content.blog.posts.1.excerpt' ? 'fr' : 'de';
  const { container } = renderBlog();
  const h3s = container.querySelectorAll('h3');
  expect(h3s[0]).not.toHaveAttribute('lang');
  expect(h3s[1]).toHaveAttribute('lang', 'fr');
  const ps = container.querySelectorAll('p');
  expect(ps[0]).not.toHaveAttribute('lang');
  expect(ps[1]).toHaveAttribute('lang', 'fr');
});

test('readMoreLabel lang applied to all blog-link elements', () => {
  mockLangOf = (path) => path === 'content.blog.readMoreLabel' ? 'en' : 'de';
  const { container } = renderBlog();
  const links = container.querySelectorAll('a.blog-link');
  links.forEach((link) => expect(link).toHaveAttribute('lang', 'en'));
});
