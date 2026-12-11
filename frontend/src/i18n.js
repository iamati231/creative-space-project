import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import Backend from 'i18next-http-backend';
import { uiResources } from './i18nUi';

const API_BASE = process.env.REACT_APP_BACKEND_URL || '/api';

i18n
  .use(Backend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: 'de',
    supportedLngs: ['de', 'en'],

    // The labels that ship with the app (the namespace "ui", i18nUi.ts) are there from the first paint and when the API does not answer.
    // The namespace "translation" is still the API's: `partialBundledLanguages` keeps the backend in use, and nothing is bundled in "translation",
    // because a namespace that is bundled for a language is never asked of the backend.
    resources: uiResources,
    partialBundledLanguages: true,

    backend: {
      loadPath: `${API_BASE}/public/translations/{{lng}}`,
      parse: (data) => {
        try {
          const parsed = JSON.parse(data);
          return parsed.data || {};
        } catch (e) {
          return {};
        }
      },
    },
    
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
    },
    
    interpolation: {
      escapeValue: false,
    },
    
    react: {
      useSuspense: false,
    },
  });

export default i18n;
