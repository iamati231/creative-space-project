import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { ContentProvider, useContent } from './ContentContext';
import SectionStatus from '../components/SectionStatus';
import api from '../services/api';

jest.mock('../services/api');

let mockLang = 'de';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { resolvedLanguage: mockLang, language: mockLang } }),
}));

function Probe() {
  const { isLoading } = useContent();
  return <div data-testid="probe">{isLoading ? 'loading' : 'loaded'}</div>;
}

function SectionProbe() {
  const { isLoading } = useContent();
  return <SectionStatus loading={isLoading} empty={false} />;
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => {
  mockLang = 'de';
  jest.clearAllMocks();
});

test('isLoading resets to true when the content language changes', async () => {
  const first = deferred();
  api.fetchContent.mockReturnValueOnce(first.promise);

  const { rerender } = render(<ContentProvider><Probe /></ContentProvider>);
  expect(screen.getByTestId('probe')).toHaveTextContent('loading');

  first.resolve({ success: true, data: { 'content.hero.title': 'Hallo' } });
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('loaded'));

  const second = deferred();
  api.fetchContent.mockReturnValueOnce(second.promise);
  api.getTranslationsForLanguage.mockResolvedValueOnce({ data: {} });

  mockLang = 'en';
  rerender(<ContentProvider><Probe /></ContentProvider>);

  expect(screen.getByTestId('probe')).toHaveTextContent('loading');

  second.resolve({ success: true, data: { 'content.hero.title': 'Hallo' } });
  await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('loaded'));
});

test('only one role=status region announces while several sections are loading', async () => {
  const first = deferred();
  api.fetchContent.mockReturnValueOnce(first.promise);

  render(
    <ContentProvider>
      <SectionProbe />
      <SectionProbe />
      <SectionProbe />
    </ContentProvider>
  );

  expect(screen.getAllByRole('status')).toHaveLength(1);
  expect(screen.getAllByText(/wird geladen/i)).toHaveLength(3);

  first.resolve({ success: true, data: {} });
  await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));
});
