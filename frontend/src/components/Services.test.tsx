import React from 'react';
import { render, screen } from '@testing-library/react';
import Services from './Services';

const renderServices = (content: any, loading?: boolean) =>
  render(<Services content={content} variant="default" loading={loading} />);

test('shows a loading state while content is loading', () => {
  renderServices({ sectionTitle: 'Services', items: [] }, true);
  expect(screen.getByText(/wird geladen/i)).toBeInTheDocument();
});

test('shows an empty state once loaded with no services', () => {
  renderServices({ sectionTitle: 'Services', items: [] }, false);
  expect(screen.getByText(/keine leistungen/i)).toBeInTheDocument();
});

test('renders service items once loaded', () => {
  renderServices({ sectionTitle: 'Services', items: [{ title: 'Webdesign', text: 'Wir bauen Seiten', icon: 'fas fa-globe' }] }, false);
  expect(screen.getByText('Webdesign')).toBeInTheDocument();
  expect(screen.queryByText(/keine leistungen/i)).not.toBeInTheDocument();
});
