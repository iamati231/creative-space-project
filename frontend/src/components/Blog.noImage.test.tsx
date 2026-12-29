/**
 * The picture of a post is optional (`image` in the section schema, empty in a new post of the editor).
 * Without a usable one there is no <img>, which the browser would show as broken.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Blog from './Blog';
import BlogDetailPage from './BlogDetailPage';

const post = (title: string, image?: string) => ({ title, image, excerpt: 'e', date: 'd', author: 'a' });
// The first one has none: it is the large card of the magazine and featured variants.
const mockPosts = [post('Ohne Bild', ''), post('Mit Bild', '/a.jpg'), post('Leerzeichen', '  '), post('Ohne Feld')];

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({ langOf: () => 'de', blog: { posts: mockPosts } }),
}));
jest.mock('../sections/useBlogPosts', () => ({
  useBlogPosts: () => ({ posts: mockPosts, loading: false }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { resolvedLanguage: 'de', language: 'de' } }),
}));

const sources = (container: HTMLElement) => Array.from(container.querySelectorAll('img')).map((img) => img.getAttribute('src'));

const renderPost = (slug: string) => render(
  <MemoryRouter initialEntries={[`/blog/${slug}`]}>
    <Routes>
      <Route path="/blog/:slug" element={<BlogDetailPage />} />
    </Routes>
  </MemoryRouter>,
);

test.each([
  ['default', ['/a.jpg']],
  ['magazine', ['/a.jpg']],
  // Only the large card has a picture here, and the first post has none.
  ['featured', []],
])('the %s list draws a picture only for a post that has one', (variant, expected) => {
  const { container } = render(
    <MemoryRouter>
      <Blog content={{ sectionTitle: 'Blog', readMoreLabel: 'Mehr' }} variant={variant as React.ComponentProps<typeof Blog>['variant']} />
    </MemoryRouter>,
  );
  expect(screen.getByText('Ohne Bild')).toBeInTheDocument();
  expect(sources(container)).toEqual(expected);
});

test('the page of a post without a picture has neither the picture nor its frame', () => {
  const { container } = renderPost('ohne-bild');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ohne Bild');
  expect(container.querySelector('.blog-hero-image-wrap')).toBeNull();
  // the one related post that has a picture
  expect(sources(container)).toEqual(['/a.jpg']);
});

test('a post with a picture keeps it, related posts without one show none', () => {
  const { container } = renderPost('mit-bild');
  expect(container.querySelector('.blog-hero-image')).toHaveAttribute('src', '/a.jpg');
  expect(container.querySelectorAll('.blog-related-card')).toHaveLength(3);
  expect(sources(container)).toEqual(['/a.jpg']);
});
