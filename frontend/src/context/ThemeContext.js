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

    // Nur Brand-Farben setzen (Primary, Secondary, Accent)
    // Hintergrund und Text-Farben NICHT überschreiben, da diese vom Dark/Light Mode abhängen
    if (brandingData['branding.primaryColor']) {
      root.style.setProperty('--primary-color', brandingData['branding.primaryColor']);
    }
    if (brandingData['branding.secondaryColor']) {
      root.style.setProperty('--secondary-color', brandingData['branding.secondaryColor']);
    }
    if (brandingData['branding.accentColor']) {
      root.style.setProperty('--accent-color', brandingData['branding.accentColor']);
    }

    // Hintergrund und Text-Farben NICHT setzen - diese werden vom Theme-Toggle gesteuert
    // backgroundColor, surfaceColor, textColor, textMutedColor werden IGNORIERT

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
    // Entferne alte Favicon-Links
    const existingLinks = document.querySelectorAll("link[rel~='icon']");
    existingLinks.forEach(link => link.remove());

    // Bestimme den Typ basierend auf der Dateiendung
    let type = 'image/x-icon';
    if (url.endsWith('.png')) type = 'image/png';
    if (url.endsWith('.svg')) type = 'image/svg+xml';
    if (url.endsWith('.jpg') || url.endsWith('.jpeg')) type = 'image/jpeg';

    // Erstelle neuen Favicon-Link
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = type;
    link.href = url;
    document.head.appendChild(link);

    // Für SVG: Zusätzlich als alternate icon
    if (url.endsWith('.svg')) {
      const alternateLink = document.createElement('link');
      alternateLink.rel = 'alternate icon';
      alternateLink.type = 'image/svg+xml';
      alternateLink.href = url;
      document.head.appendChild(alternateLink);
    }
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
