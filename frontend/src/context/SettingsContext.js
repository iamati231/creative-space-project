import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const SettingsContext = createContext({});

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
  };

  const getSetting = (key, fallback = '') => settings[key] ?? fallback;

  const getUiSetting = (category, key, fallback = '') => uiSettings?.[category]?.[key] ?? fallback;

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

export function useSettings() {
  return useContext(SettingsContext);
}
