import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Blog from './Blog';

// The posts are not content of the section: the blog reads them through its own data hook (until the cutover: the context).
let mockContent: any;
jest.mock('../context/ContentContext', () => ({
  useContent: () => mockContent,
}));

const renderBlog = (content: any = { sectionTitle: 'Blog', readMoreLabel: 'Weiterlesen' }) =>
  render(<MemoryRouter><Blog content={content} variant="default" /></MemoryRouter>);

test('shows a loading state while content is loading', () => {
  mockContent = { blog: { posts: [] }, isLoading: true };
  renderBlog();
  expect(screen.getByText(/wird geladen/i)).toBeInTheDocument();
});

test('shows an empty state once loaded with no posts', () => {
  mockContent = { blog: { posts: [] }, isLoading: false };
  renderBlog();
  expect(screen.getByText(/keine blogbeiträge/i)).toBeInTheDocument();
});

test('renders posts once loaded', () => {
  mockContent = {
    blog: { posts: [{ title: 'Erster Post', excerpt: 'Hallo', date: '2026-01-01', author: 'A' }] },
    isLoading: false,
  };
  renderBlog();
  expect(screen.getByText('Erster Post')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Weiterlesen' })).toHaveAttribute('href', '/blog/erster-post');
  expect(screen.queryByText(/keine blogbeiträge/i)).not.toBeInTheDocument();
});
