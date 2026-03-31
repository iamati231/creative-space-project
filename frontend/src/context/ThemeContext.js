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
      const res = await api.fetchBranding();
      if (res.success && res.data) {
        const brandingData = res.data;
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

    // Farben
    if (brandingData['branding.primaryColor']) root.style.setProperty('--primary-color', brandingData['branding.primaryColor']);
    if (brandingData['branding.secondaryColor']) root.style.setProperty('--secondary-color', brandingData['branding.secondaryColor']);
    if (brandingData['branding.accentColor']) root.style.setProperty('--accent-color', brandingData['branding.accentColor']);
    if (brandingData['branding.backgroundColor']) root.style.setProperty('--bg-color', brandingData['branding.backgroundColor']);
    if (brandingData['branding.surfaceColor']) root.style.setProperty('--card-bg', brandingData['branding.surfaceColor']);
    if (brandingData['branding.textColor']) root.style.setProperty('--text-color', brandingData['branding.textColor']);
    if (brandingData['branding.textMutedColor']) root.style.setProperty('--text-muted', brandingData['branding.textMutedColor']);

    // Typografie
    if (brandingData['branding.fontFamily']) {
      ensureGoogleFontLoaded(brandingData['branding.fontFamily']);
      root.style.setProperty('--font-family', brandingData['branding.fontFamily']);
    }
    if (brandingData['branding.fontHeading']) {
      ensureGoogleFontLoaded(brandingData['branding.fontHeading']);
      root.style.setProperty('--font-heading', brandingData['branding.fontHeading']);
    }
    if (brandingData['branding.fontSizeBase']) {
      root.style.setProperty('--font-size-base', brandingData['branding.fontSizeBase']);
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
    const cleanUrl = url.split('?')[0].toLowerCase();
    let type = 'image/x-icon';
    if (cleanUrl.endsWith('.png')) type = 'image/png';
    if (cleanUrl.endsWith('.svg')) type = 'image/svg+xml';
    if (cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg')) type = 'image/jpeg';

    // Erstelle neuen Favicon-Link
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = type;
    link.href = url;
    document.head.appendChild(link);

    // Für SVG: Zusätzlich als alternate icon
    if (cleanUrl.endsWith('.svg')) {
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

function ensureGoogleFontLoaded(fontStack) {
  if (!fontStack) return;
  const firstFont = fontStack.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '');
  if (!firstFont) return;

  const googleFonts = ['Inter', 'Poppins', 'Montserrat', 'Roboto', 'Open Sans', 'Lato', 'Nunito'];
  if (!googleFonts.includes(firstFont)) return;

  const id = `google-font-${firstFont.toLowerCase().replace(/\s+/g, '-')}`;
  if (document.getElementById(id)) return;

  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(firstFont).replace(/%20/g, '+')}:wght@300;400;500;600;700&display=swap`;
  document.head.appendChild(link);
}
