import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { ContentProvider, useContent } from './ContentContext';
import api from '../services/api';

jest.mock('../services/api');

let mockLang = 'de';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { resolvedLanguage: mockLang, language: mockLang } }),
}));

function LangProbe({ path }) {
  const { langOf } = useContent();
  return <div data-testid="lang">{langOf(path)}</div>;
}

function HtmlLangProbe() {
  return <div data-testid="htmllang">{document.documentElement.lang}</div>;
}

beforeEach(() => {
  mockLang = 'de';
  document.documentElement.lang = '';
  jest.clearAllMocks();
});

test('sets document.documentElement.lang to "de" on initial mount', async () => {
  api.fetchContent.mockResolvedValueOnce({ success: true, data: { 'content.hero.title': 'Hallo' } });
  render(<ContentProvider><HtmlLangProbe /></ContentProvider>);
  await waitFor(() => expect(document.documentElement.lang).toBe('de'));
});

test('sets document.documentElement.lang to the UI language when it switches to "en"', async () => {
  api.fetchContent.mockResolvedValue({ success: true, data: { 'content.hero.title': 'Hallo' } });
  api.getTranslationsForLanguage.mockResolvedValue({ data: {} });

  const { rerender } = render(<ContentProvider><HtmlLangProbe /></ContentProvider>);
  await waitFor(() => expect(document.documentElement.lang).toBe('de'));

  mockLang = 'en';
  rerender(<ContentProvider><HtmlLangProbe /></ContentProvider>);
  await waitFor(() => expect(document.documentElement.lang).toBe('en'));
});

test('langOf returns "de" for untranslated content (German fallback)', async () => {
  api.fetchContent.mockResolvedValueOnce({ success: true, data: { 'content.hero.title': 'Hallo' } });
  render(<ContentProvider><LangProbe path="content.hero.title" /></ContentProvider>);
  await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('de'));
});

test('langOf returns the active UI language for a path that received a direct translation', async () => {
  mockLang = 'en';
  api.fetchContent.mockResolvedValueOnce({ success: true, data: { 'content.hero.title': 'Hallo' } });
  api.getTranslationsForLanguage.mockResolvedValueOnce({ data: { 'content.hero.title': 'Hello' } });

  render(<ContentProvider><LangProbe path="content.hero.title" /></ContentProvider>);
  await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('en'));
});

test('langOf returns the active UI language for a leaf that was translated inside a nested JSON', async () => {
  mockLang = 'en';
  const navLinks = JSON.stringify([{ label: 'Start', href: '#hero' }, { label: 'Über uns', href: '#about' }]);
  api.fetchContent.mockResolvedValueOnce({ success: true, data: { 'content.header.navLinks': navLinks } });
  api.getTranslationsForLanguage.mockResolvedValueOnce({
    data: { 'content.header.navLinks.0.label': 'Home' },
  });

  render(<ContentProvider><LangProbe path="content.header.navLinks.0.label" /></ContentProvider>);
  await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('en'));
});

test('langOf returns "de" for a leaf that was NOT translated even when other leaves were', async () => {
  mockLang = 'en';
  const navLinks = JSON.stringify([{ label: 'Start', href: '#hero' }, { label: 'Über uns', href: '#about' }]);
  api.fetchContent.mockResolvedValueOnce({ success: true, data: { 'content.header.navLinks': navLinks } });
  api.getTranslationsForLanguage.mockResolvedValueOnce({
    data: { 'content.header.navLinks.0.label': 'Home' },
  });

  render(<ContentProvider><LangProbe path="content.header.navLinks.1.label" /></ContentProvider>);
  await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('de'));
});

test('langOf inherits lang from a parent flat key when the whole JSON was directly replaced', async () => {
  mockLang = 'en';
  const translatedNav = JSON.stringify([{ label: 'Home', href: '#hero' }]);
  api.fetchContent.mockResolvedValueOnce({ success: true, data: { 'content.header.navLinks': JSON.stringify([{ label: 'Start', href: '#hero' }]) } });
  api.getTranslationsForLanguage.mockResolvedValueOnce({
    data: { 'content.header.navLinks': translatedNav },
  });

  render(<ContentProvider><LangProbe path="content.header.navLinks.0.label" /></ContentProvider>);
  await waitFor(() => expect(screen.getByTestId('lang')).toHaveTextContent('en'));
});
