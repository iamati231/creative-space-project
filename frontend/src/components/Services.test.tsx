import React from 'react';
import { render, screen } from '@testing-library/react';
import Services from './Services';

let mockContent: any;
jest.mock('../context/ContentContext', () => ({
  useContent: () => mockContent,
}));

test('shows a loading state while content is loading', () => {
  mockContent = { services: { sectionTitle: 'Services', items: [] }, isLoading: true };
  render(<Services />);
  expect(screen.getByRole('status')).toHaveTextContent(/wird geladen/i);
});

test('shows an empty state once loaded with no services', () => {
  mockContent = { services: { sectionTitle: 'Services', items: [] }, isLoading: false };
  render(<Services />);
  expect(screen.getByText(/keine leistungen/i)).toBeInTheDocument();
});

test('renders service items once loaded', () => {
  mockContent = {
    services: { sectionTitle: 'Services', items: [{ title: 'Webdesign', text: 'Wir bauen Seiten', icon: 'fas fa-globe' }] },
    isLoading: false,
  };
  render(<Services />);
  expect(screen.getByText('Webdesign')).toBeInTheDocument();
  expect(screen.queryByText(/keine leistungen/i)).not.toBeInTheDocument();
});
