import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import Backend from 'i18next-http-backend';

const API_BASE = process.env.REACT_APP_BACKEND_URL || '/api';

i18n
  .use(Backend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: 'de',
    supportedLngs: ['de', 'en'],
    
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
