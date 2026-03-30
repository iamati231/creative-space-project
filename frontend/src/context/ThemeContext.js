import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const ThemeContext = createContext({});

export function ThemeProvider({ children }) {
  const [branding, setBranding] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadBranding();
  }, []);

  const loadBranding = async () => {
    try {
      const res = await api.fetchUiSettings();
      if (res.success && res.data && res.data.branding) {
        const brandingData = res.data.branding;
        setBranding(brandingData);
        applyTheme(brandingData);
      }
    } catch (error) {
      console.warn('Branding konnte nicht geladen werden, verwende Defaults');
    } finally {
      setLoading(false);
    }
  };

  const applyTheme = (brandingData) => {
    const root = document.documentElement;

    // Farben als CSS Custom Properties setzen
    if (brandingData['branding.primaryColor']) {
      root.style.setProperty('--primary-color', brandingData['branding.primaryColor']);
    }
    if (brandingData['branding.secondaryColor']) {
      root.style.setProperty('--secondary-color', brandingData['branding.secondaryColor']);
    }
    if (brandingData['branding.accentColor']) {
      root.style.setProperty('--accent-color', brandingData['branding.accentColor']);
    }
    if (brandingData['branding.backgroundColor']) {
      root.style.setProperty('--bg-color', brandingData['branding.backgroundColor']);
    }
    if (brandingData['branding.surfaceColor']) {
      root.style.setProperty('--surface-color', brandingData['branding.surfaceColor']);
    }
    if (brandingData['branding.textColor']) {
      root.style.setProperty('--text-color', brandingData['branding.textColor']);
    }
    if (brandingData['branding.textMutedColor']) {
      root.style.setProperty('--text-muted', brandingData['branding.textMutedColor']);
    }

    // Schriftarten
    if (brandingData['branding.fontFamily']) {
      root.style.setProperty('--font-family', brandingData['branding.fontFamily']);
    }
    if (brandingData['branding.fontHeading']) {
      root.style.setProperty('--font-heading', brandingData['branding.fontHeading']);
    }

    // Favicon setzen
    if (brandingData['branding.faviconUrl']) {
      setFavicon(brandingData['branding.faviconUrl']);
    }
  };

  const setFavicon = (url) => {
    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = url;
  };

  const getLogo = () => {
    if (!branding) return null;
    return {
      url: branding['branding.logoUrl'] || '',
      text: branding['branding.logoText'] || 'CreativeSpace'
    };
  };

  return (
    <ThemeContext.Provider value={{ branding, loading, getLogo, reload: loadBranding }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
