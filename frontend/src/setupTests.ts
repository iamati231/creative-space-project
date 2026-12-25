import '@testing-library/jest-dom';
import { randomFillSync, randomUUID } from 'crypto';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { uiResources } from './i18nUi';

// jsdom has no window.crypto. A browser has getRandomValues everywhere, randomUUID only on https and localhost.
Object.defineProperty(window, 'crypto', { value: { getRandomValues: randomFillSync, randomUUID } });

// jsdom has no modal dialogs: the open state and the close event are what the library of the page editor relies on.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

// The components find the i18next instance as they do in the browser (initReactI18next). Here it speaks German, as the site does by default,
// and holds the labels that ship with the app (i18nUi.ts) and nothing from the API: a test that wants English makes an instance of its own.
// It is an instance of its own, not the default one of i18next, which is the one that i18n.js configures (i18n.test.js loads that file).
i18next.createInstance().use(initReactI18next).init({
  lng: 'de',
  fallbackLng: 'de',
  supportedLngs: ['de', 'en'],
  resources: uiResources,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});
