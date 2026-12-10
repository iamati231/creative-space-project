/**
 * The configuration of i18next that the app runs on (i18n.js), with the backend that asks the API for the translations replaced by one that
 * answers at once. What is pinned: German and English are the languages of the site and there is no third one; the labels that ship with the
 * app (the namespace "ui", i18nUi.ts) are there from the first paint and are never asked of the API; and the namespace "translation" is still
 * the API's. A namespace that is bundled for a language is never asked of the backend, so bundling the labels there would silently stop the
 * translations of the API from loading.
 */
jest.mock('i18next-http-backend', () => {
  class FakeBackend {
    init() {}
    read(language, namespace, callback) {
      FakeBackend.requests.push(`${language}|${namespace}`);
      callback(null, { 'admin.dashboard': `Dashboard (${language})` });
    }
  }
  FakeBackend.type = 'backend';
  FakeBackend.requests = [];
  return { __esModule: true, default: FakeBackend };
});

import Backend from 'i18next-http-backend';
import i18n from './i18n';

const initialized = () => new Promise((resolve) => (i18n.isInitialized ? resolve() : i18n.on('initialized', resolve)));

describe('the i18next of the app', () => {
  beforeAll(initialized);

  it('has the two languages of the site, German and English, and no other', () => {
    expect(i18n.options.supportedLngs.filter((language) => language !== 'cimode')).toEqual(['de', 'en']);
    expect(i18n.options.fallbackLng).toEqual(['de']);
  });

  it('has the labels that ship with the app in both languages at once, before and without an answer of the API', () => {
    expect(i18n.t('hero.scrollDown', { ns: 'ui', lng: 'de' })).toBe('Zum nächsten Abschnitt');
    expect(i18n.t('hero.scrollDown', { ns: 'ui', lng: 'en' })).toBe('Go to next section');
  });

  it('never asks the API for the labels that ship with the app', () => {
    expect(Backend.requests.filter((request) => request.endsWith('|ui'))).toEqual([]);
  });

  it('still asks the API for the translations (the namespace "translation"), and uses its answer next to the bundled labels', async () => {
    expect(Backend.requests).toContain(`${i18n.language}|translation`);
    expect(i18n.t('admin.dashboard')).toBe(`Dashboard (${i18n.language})`);
    // the answer of the API for German is there for the fallback language, too
    await i18n.loadLanguages('de');
    expect(i18n.t('admin.dashboard', { lng: 'de' })).toBe('Dashboard (de)');
  });
});
