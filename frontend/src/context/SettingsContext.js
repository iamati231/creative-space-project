import React, { createContext, useContext, useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../services/api';

const SettingsContext = createContext({
  settings: {},
  uiSettings: {},
  loading: true,
  loadedSettings: null,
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

// The tags SeoHtml stamps into the shell for a CMS page. The built index.html has none of them.
const PAGE_TAGS = 'meta[name="description"], meta[name="keywords"], meta[name="robots"], meta[property^="og:"], link[rel="canonical"]';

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
  // What the server answered, without the defaults above: DocumentHead writes nothing it was not told.
  const [loadedSettings, setLoadedSettings] = useState(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const [settingsRes, uiRes] = await Promise.all([api.fetchSettings(), api.fetchUiSettings()]);

      if (settingsRes.success && settingsRes.data) {
        setSettings({ ...defaultSettings, ...settingsRes.data });
        setLoadedSettings(settingsRes.data);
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
        loadedSettings,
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

function applySettings(settingsData) {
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
}

function readServedHead() {
  // SeoHtml always writes a canonical: with one, the server stamped this document for this path.
  if (!document.querySelector('link[rel="canonical"]')) return null;
  return { pathname: window.location.pathname, title: document.title, tags: [...document.head.querySelectorAll(PAGE_TAGS)] };
}

/**
 * Writes the title and meta tags of the route: the CMS page the server stamped keeps the server's values, every other route
 * gets the site's. It sits inside the router, so that in-app navigation swaps them.
 * shortcut: only the loaded document's own tags are known. No in-app link leads to another CMS page today; once one does,
 * that page's SEO has to be read from the pages API.
 */
export function DocumentHead() {
  const { pathname } = useLocation();
  const { loadedSettings } = useSettings();
  const [served] = useState(readServedHead); // read on the first render, before anything here writes to the head

  useEffect(() => {
    // No tag of the CMS page (noindex, its OG image) may stay behind on another route: take them all out, then write.
    if (served) document.head.querySelectorAll(PAGE_TAGS).forEach((tag) => tag.remove());

    if (served?.pathname === pathname) {
      document.title = served.title;
      document.head.append(...served.tags);
      // The one tag the server never stamps.
      if (loadedSettings?.['site.name']) upsertMetaProperty('og:site_name', loadedSettings['site.name']);
      return;
    }
    if (served) document.title = defaultSettings['site.name']; // the plain shell's title, until the settings say otherwise
    if (loadedSettings) applySettings(loadedSettings);
  }, [served, pathname, loadedSettings]);

  return null;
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
