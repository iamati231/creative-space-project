import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const ThemeContext = createContext({
  branding: null,
  loading: true,
  getLogo: () => null,
  reload: async () => {},
  resolveAssetUrl: (url) => url || '',
});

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

    if (brandingData['branding.primaryColor']) root.style.setProperty('--primary-color', brandingData['branding.primaryColor']);
    if (brandingData['branding.secondaryColor']) root.style.setProperty('--secondary-color', brandingData['branding.secondaryColor']);
    if (brandingData['branding.accentColor']) root.style.setProperty('--accent-color', brandingData['branding.accentColor']);
    if (brandingData['branding.backgroundColor']) {
      root.style.setProperty('--brand-bg-light', brandingData['branding.backgroundColor']);
      root.style.setProperty('--brand-bg-dark', `color-mix(in srgb, ${brandingData['branding.backgroundColor']} 20%, #020617)`);
    }
    if (brandingData['branding.surfaceColor']) {
      root.style.setProperty('--brand-surface-light', brandingData['branding.surfaceColor']);
      root.style.setProperty('--brand-surface-dark', `color-mix(in srgb, ${brandingData['branding.surfaceColor']} 22%, #0f172a)`);
    }
    if (brandingData['branding.textColor']) {
      root.style.setProperty('--brand-text-light', brandingData['branding.textColor']);
      root.style.setProperty('--brand-text-dark', `color-mix(in srgb, ${brandingData['branding.textColor']} 15%, #f8fafc)`);
    }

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

    if (brandingData['branding.layoutVariant']) {
      root.setAttribute('data-layout', brandingData['branding.layoutVariant']);
    }

    if (brandingData['branding.sectionSpacing']) {
      root.style.setProperty('--section-spacing', brandingData['branding.sectionSpacing']);
    }
    if (brandingData['branding.headerSpacing']) {
      root.style.setProperty('--spacing-header', brandingData['branding.headerSpacing']);
    }
    if (brandingData['branding.aboutSpacing']) {
      root.style.setProperty('--spacing-about', brandingData['branding.aboutSpacing']);
    }
    if (brandingData['branding.servicesSpacing']) {
      root.style.setProperty('--spacing-services', brandingData['branding.servicesSpacing']);
    }
    if (brandingData['branding.portfolioSpacing']) {
      root.style.setProperty('--spacing-portfolio', brandingData['branding.portfolioSpacing']);
    }
    if (brandingData['branding.blogSpacing']) {
      root.style.setProperty('--spacing-blog', brandingData['branding.blogSpacing']);
    }
    if (brandingData['branding.contactSpacing']) {
      root.style.setProperty('--spacing-contact', brandingData['branding.contactSpacing']);
    }
    if (brandingData['branding.containerMaxWidth']) {
      root.style.setProperty('--container-max-width', brandingData['branding.containerMaxWidth']);
    }
    if (brandingData['branding.contentGap']) {
      root.style.setProperty('--content-gap', brandingData['branding.contentGap']);
    }
    if (brandingData['branding.cardPadding']) {
      root.style.setProperty('--card-padding', brandingData['branding.cardPadding']);
    }

    if (brandingData['branding.radiusBase']) {
      root.style.setProperty('--radius-base', brandingData['branding.radiusBase']);
    }

    const shadowStrength = brandingData['branding.shadowStrength'] || 'medium';
    const shadowMap = {
      soft: '0 2px 8px rgba(0,0,0,0.06)',
      medium: '0 10px 30px rgba(0,0,0,0.1)',
      strong: '0 20px 40px rgba(0,0,0,0.18)',
    };
    root.style.setProperty('--card-shadow', shadowMap[shadowStrength] || shadowMap.medium);
    root.setAttribute('data-theme-style', resolveThemeStyle(brandingData));

    if (brandingData['branding.faviconUrl']) {
      setFavicon(resolveAssetUrl(brandingData['branding.faviconUrl'], true));
    }
  };

  const setFavicon = (url) => {
    const existingLinks = document.querySelectorAll("link[rel~='icon']");
    existingLinks.forEach((link) => link.remove());

    const cleanUrl = url.split('?')[0].toLowerCase();
    let type = 'image/x-icon';
    if (cleanUrl.endsWith('.png')) type = 'image/png';
    if (cleanUrl.endsWith('.svg')) type = 'image/svg+xml';
    if (cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg')) type = 'image/jpeg';

    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = type;
    link.href = url;
    document.head.appendChild(link);
  };

  const getLogo = () => {
    if (!branding) return null;
    return {
      url: resolveAssetUrl(branding['branding.logoUrl'] || '', true),
      text: branding['branding.logoText'] || 'CreativeSpace',
      display: branding['branding.logoDisplay'] || 'both',
      position: branding['branding.logoPosition'] || 'left',
      size: Number(branding['branding.logoSize'] || 42),
    };
  };

  return (
    <ThemeContext.Provider value={{ branding, loading, getLogo, reload: loadBranding, resolveAssetUrl }}>
      {children}
    </ThemeContext.Provider>
  );
}

function resolveThemeStyle(brandingData) {
  const explicit = String(brandingData?.['branding.theme.style'] || '').toLowerCase().trim();
  const activePreset = String(brandingData?.['branding.theme.active'] || '').toLowerCase().trim();
  const candidate = explicit || activePreset;

  if (candidate.includes('minimal') || candidate.includes('clean')) return 'minimal';
  if (candidate.includes('editorial')) return 'editorial';
  if (candidate.includes('classic')) return 'minimal';
  if (candidate.includes('vibrant') || candidate.includes('neon') || candidate.includes('bold')) return 'vibrant';

  return 'default';
}

export function useTheme() {
  return useContext(ThemeContext);
}

function ensureGoogleFontLoaded(fontStack) {
  if (!fontStack) return;
  const firstFont = fontStack.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '');
  if (!firstFont) return;

  const googleFonts = ['Inter', 'Poppins', 'Montserrat', 'Roboto', 'Open Sans', 'Lato', 'Nunito', 'Playfair Display', 'Merriweather', 'Source Sans 3', 'Rubik', 'DM Sans', 'Work Sans', 'Raleway', 'Fira Sans', 'Oswald'];
  if (!googleFonts.includes(firstFont)) return;

  const id = `google-font-${firstFont.toLowerCase().replace(/\s+/g, '-')}`;
  if (document.getElementById(id)) return;

  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(firstFont).replace(/%20/g, '+')}:wght@300;400;500;600;700&display=swap`;
  document.head.appendChild(link);
}

function resolveAssetUrl(url, withCacheBust = false) {
  if (!url) return '';
  let resolved = '';

  if (/^https?:\/\//i.test(url)) {
    resolved = url;
  } else if (url.startsWith('/api/')) {
    const backendOrigin = getBackendOrigin();
    resolved = `${backendOrigin}${url}`;
  } else if (url.startsWith('/')) {
    resolved = `${window.location.origin}${url}`;
  } else {
    resolved = `${window.location.origin}/${url}`;
  }

  if (!withCacheBust) return resolved;
  const sep = resolved.includes('?') ? '&' : '?';
  return `${resolved}${sep}v=${Date.now()}`;
}

function getBackendOrigin() {
  const envOrigin = process.env.REACT_APP_BACKEND_ORIGIN;
  if (envOrigin) return envOrigin.replace(/\/$/, '');

  if (window.location.hostname === 'localhost' && window.location.port === '3000') {
    return 'http://localhost:8080';
  }

  return window.location.origin;
}
