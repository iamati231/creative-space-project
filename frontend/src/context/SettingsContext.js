import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const SettingsContext = createContext({
  settings: {},
  uiSettings: {},
  loading: true,
  getSetting: (_key, fallback = '') => fallback,
  getUiSetting: (_category, _key, fallback = '') => fallback,
  getFeatureEnabled: (_key, fallback = false) => fallback,
  getContactNumber: (_key, fallback = 0) => fallback,
  reload: async () => {},
});

const defaultSettings = {
  'site.name': 'Creative Space',
  'site.tagline': 'Kreativität trifft Innovation.',
  'site.url': 'http://localhost',
};

const defaultUiSettings = {
  system: {},
  feature: {
    'feature.blog.enabled': 'true',
    'feature.portfolio.enabled': 'true',
    'feature.contact.upload.enabled': 'true',
  },
  contact: {
    'contact.max.files': '5',
    'contact.max.file.size.mb': '10',
    'contact.allowed.types': 'pdf,doc,docx,png,jpg,jpeg,zip',
  },
  branding: {},
};

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(defaultSettings);
  const [uiSettings, setUiSettings] = useState(defaultUiSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const [settingsRes, uiRes] = await Promise.all([api.fetchSettings(), api.fetchUiSettings()]);

      if (settingsRes.success && settingsRes.data) {
        setSettings({ ...defaultSettings, ...settingsRes.data });
        applySettings(settingsRes.data);
      }

      if (uiRes.success && uiRes.data) {
        setUiSettings({ ...defaultUiSettings, ...uiRes.data });
      }
    } catch (error) {
      console.warn('Settings konnten nicht geladen werden, verwende Defaults');
    } finally {
      setLoading(false);
    }
  };

  const applySettings = (settingsData) => {
    if (settingsData['site.name']) {
      document.title = settingsData['site.name'];
    }

    const tagline = settingsData['site.tagline'];
    if (tagline) {
      let metaDesc = document.querySelector('meta[name="description"]');
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.name = 'description';
        document.head.appendChild(metaDesc);
      }
      metaDesc.content = tagline;
    }


    if (settingsData['site.name']) {
      upsertMetaProperty('og:site_name', settingsData['site.name']);
    }

    if (tagline) {
      upsertMetaProperty('og:description', tagline);
    }

    if (settingsData['site.url']) {
      const normalizedUrl = String(settingsData['site.url']).replace(/\/$/, '');
      upsertMetaProperty('og:url', normalizedUrl);
      upsertCanonical(normalizedUrl);
    }
  };

  // SettingsSeeder seeds every known key (even optional overrides, as an empty-string
  // sentinel) before the frontend ever loads, so once loading is done, a key that's still
  // undefined here almost always means the caller used the wrong accessor/category for it
  // (e.g. a BRANDING-only setting requested via getSetting, which only ever sees SYSTEM) -
  // the same class of bug Header.tsx and Footer.tsx each independently had. Warn instead of
  // silently handing back the fallback forever.
  const getSetting = (key, fallback = '') => {
    const value = settings[key];
    if (value === undefined && !loading && process.env.NODE_ENV !== 'production') {
      console.warn(`getSetting: unknown key "${key}" - is this a category setting that needs getUiSetting() instead?`);
    }
    return value ?? fallback;
  };

  const getUiSetting = (category, key, fallback = '') => {
    const value = uiSettings?.[category]?.[key];
    if (value === undefined && !loading && process.env.NODE_ENV !== 'production') {
      console.warn(`getUiSetting: unknown setting "${category}.${key}" - check it's seeded under this category.`);
    }
    return value ?? fallback;
  };

  const getFeatureEnabled = (key, fallback = true) => {
    const value = getUiSetting('feature', key, String(fallback));
    return String(value).toLowerCase() === 'true';
  };

  const getContactNumber = (key, fallback) => {
    const raw = getUiSetting('contact', key, String(fallback));
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  return (
    <SettingsContext.Provider
      value={{
        settings,
        uiSettings,
        loading,
        getSetting,
        getUiSetting,
        getFeatureEnabled,
        getContactNumber,
        reload: loadSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}


function upsertMetaProperty(property, content) {
  let meta = document.querySelector(`meta[property="${property}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('property', property);
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', content);
}

function upsertCanonical(url) {
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', url);
}

export function useSettings() {
  return useContext(SettingsContext);
}
