import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const SettingsContext = createContext({});

const defaultSettings = {
  'settings.siteTitle': 'Creative Space',
  'settings.siteDescription': 'Ihre kreative Agentur',
  'settings.contactEmail': 'info@example.com',
};

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(defaultSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const res = await api.fetchSettings();
      if (res.success && res.data) {
        setSettings({ ...defaultSettings, ...res.data });
        applySettings(res.data);
      }
    } catch (error) {
      console.warn('Settings konnten nicht geladen werden, verwende Defaults');
    } finally {
      setLoading(false);
    }
  };

  const applySettings = (settingsData) => {
    // Document Title
    if (settingsData['settings.siteTitle']) {
      document.title = settingsData['settings.siteTitle'];
    }

    // Meta Description
    if (settingsData['settings.siteDescription']) {
      let metaDesc = document.querySelector('meta[name="description"]');
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.name = 'description';
        document.head.appendChild(metaDesc);
      }
      metaDesc.content = settingsData['settings.siteDescription'];
    }
  };

  const getSetting = (key, fallback = '') => {
    return settings[key] || fallback;
  };

  return (
    <SettingsContext.Provider value={{ settings, loading, getSetting, reload: loadSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
