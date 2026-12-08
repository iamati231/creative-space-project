import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Blog from './Blog';

let mockContent: any;
jest.mock('../context/ContentContext', () => ({
  useContent: () => mockContent,
}));

const renderBlog = () => render(<MemoryRouter><Blog /></MemoryRouter>);

test('shows a loading state while content is loading', () => {
  mockContent = { blog: { sectionTitle: 'Blog', posts: [] }, isLoading: true };
  renderBlog();
  expect(screen.getByRole('status')).toHaveTextContent(/wird geladen/i);
});

test('shows an empty state once loaded with no posts', () => {
  mockContent = { blog: { sectionTitle: 'Blog', posts: [] }, isLoading: false };
  renderBlog();
  expect(screen.getByText(/keine blogbeiträge/i)).toBeInTheDocument();
});

test('renders posts once loaded', () => {
  mockContent = {
    blog: {
      sectionTitle: 'Blog',
      readMoreLabel: 'Weiterlesen',
      posts: [{ title: 'Erster Post', excerpt: 'Hallo', date: '2026-01-01', author: 'A' }],
    },
    isLoading: false,
  };
  renderBlog();
  expect(screen.getByText('Erster Post')).toBeInTheDocument();
  expect(screen.queryByText(/keine blogbeiträge/i)).not.toBeInTheDocument();
});
