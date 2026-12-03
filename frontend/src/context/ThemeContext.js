import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';
import { resolvePalette, applyPaletteVars, resolveThemeStyle } from '../utils/themePalette';

const ThemeContext = createContext({
  branding: null,
  loading: true,
  colorMode: 'auto',
  setColorMode: (_mode) => {},
  getLogo: () => null,
  reload: async () => {},
  resolveAssetUrl: (url) => url || '',
});

export function ThemeProvider({ children }) {
  const [branding, setBranding] = useState(null);
  const [loading, setLoading] = useState(true);
  // colorMode: visitor localStorage preference wins over branding setting
  const [colorMode, setColorModeState] = useState(
    () => localStorage.getItem('theme') || 'auto'
  );

  useEffect(() => {
    loadBranding();
  }, []);

  // Apply the stored color mode IMMEDIATELY on mount (before branding API responds)
  // so the header never shows dark text on a dark sticky background.
  useEffect(() => {
    const storedMode = localStorage.getItem('theme');
    if (storedMode) {
      applyColorMode(document.documentElement, storedMode);
    }
  }, []); // runs once, synchronously before branding fetch completes

  // Expose a stable setColorMode for Header toggle + admin panel
  const setColorMode = (mode) => {
    setColorModeState(mode);
    applyColorMode(document.documentElement, mode);
    // A deliberate 'auto' choice is persisted as the literal string, distinct from
    // "visitor never interacted" (no key at all) — see loadBranding's priority order.
    localStorage.setItem('theme', mode);
  };

  // React to system color scheme changes when colorMode = 'auto'
  useEffect(() => {
    if (colorMode !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e) => {
      document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [colorMode]);

  const loadBranding = async () => {
    try {
      const res = await api.fetchBranding();
      if (res.success && res.data) {
        const brandingData = res.data;
        setBranding(brandingData);
        applyTheme(brandingData);
        // Visitor localStorage preference wins; fall back to admin setting
        const effectiveMode = localStorage.getItem('theme') || brandingData['branding.colorMode'] || 'auto';
        setColorModeState(effectiveMode);
        applyColorMode(document.documentElement, effectiveMode);
      }
    } catch (error) {
      console.warn('Branding konnte nicht geladen werden, verwende Defaults');
    } finally {
      setLoading(false);
    }
  };

  const applyTheme = (brandingData) => {
    const root = document.documentElement;
    // Preset values provide defaults, but explicitly saved branding keys must win.
    const themed = { ...resolveActivePresetValues(brandingData), ...brandingData };

    // ── Full light/dark palette (background/surface/text/brand/link/cta/focus) ──
    // Single source of truth shared with LivePreview and ThemePresetPicker.
    applyPaletteVars((name, value) => root.style.setProperty(name, value), resolvePalette(themed));

    if (themed['branding.fontFamily']) {
      ensureGoogleFontLoaded(themed['branding.fontFamily']);
      root.style.setProperty('--font-family', themed['branding.fontFamily']);
    }
    if (themed['branding.fontHeading']) {
      ensureGoogleFontLoaded(themed['branding.fontHeading']);
      root.style.setProperty('--font-heading', themed['branding.fontHeading']);
    }
    if (themed['branding.fontSizeBase']) {
      root.style.setProperty('--font-size-base', themed['branding.fontSizeBase']);
    }

    if (themed['branding.layoutVariant']) {
      root.setAttribute('data-layout', themed['branding.layoutVariant']);
    }

    if (themed['branding.sectionSpacing']) {
      root.style.setProperty('--section-spacing', themed['branding.sectionSpacing']);
    }
    if (themed['branding.headerSpacing']) {
      root.style.setProperty('--spacing-header', themed['branding.headerSpacing']);
    }
    if (themed['branding.aboutSpacing']) {
      root.style.setProperty('--spacing-about', normalizeSectionSpacing(themed['branding.aboutSpacing']));
    }
    if (themed['branding.servicesSpacing']) {
      root.style.setProperty('--spacing-services', normalizeSectionSpacing(themed['branding.servicesSpacing']));
    }
    if (themed['branding.portfolioSpacing']) {
      root.style.setProperty('--spacing-portfolio', normalizeSectionSpacing(themed['branding.portfolioSpacing']));
    }
    if (themed['branding.blogSpacing']) {
      root.style.setProperty('--spacing-blog', normalizeSectionSpacing(themed['branding.blogSpacing']));
    }
    if (themed['branding.contactSpacing']) {
      root.style.setProperty('--spacing-contact', normalizeSectionSpacing(themed['branding.contactSpacing']));
    }
    if (themed['branding.containerMaxWidth']) {
      root.style.setProperty('--container-max-width', themed['branding.containerMaxWidth']);
    }
    if (themed['branding.contentGap']) {
      root.style.setProperty('--content-gap', themed['branding.contentGap']);
    }
    if (themed['branding.cardPadding']) {
      root.style.setProperty('--card-padding', themed['branding.cardPadding']);
    }

    if (themed['branding.radiusBase']) {
      root.style.setProperty('--radius-base', themed['branding.radiusBase']);
    }

    const shadowStrength = themed['branding.shadowStrength'] || 'medium';
    const shadowMap = {
      soft: '0 2px 8px rgba(0,0,0,0.06)',
      medium: '0 10px 30px rgba(0,0,0,0.1)',
      strong: '0 20px 40px rgba(0,0,0,0.18)',
    };
    root.style.setProperty('--card-shadow', shadowMap[shadowStrength] || shadowMap.medium);
    root.setAttribute('data-theme-style', resolveThemeStyle(themed));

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
    <ThemeContext.Provider value={{ branding, loading, colorMode, setColorMode, getLogo, reload: loadBranding, resolveAssetUrl }}>
      {children}
    </ThemeContext.Provider>
  );
}

function normalizeSectionSpacing(value) {
  const normalized = String(value || '').trim();
  if (!normalized || normalized === '100px') return 'var(--section-spacing)';
  return normalized;
}

function resolveActivePresetValues(brandingData) {
  const fallbackClassic = {
    'branding.primaryColor': '#6366F1',
    'branding.secondaryColor': '#8B5CF6',
    'branding.accentColor': '#EC4899',
    'branding.backgroundColor': '#F8FAFC',
    'branding.surfaceColor': '#FFFFFF',
    'branding.textColor': '#0F172A',
    'branding.fontFamily': 'Inter, system-ui, sans-serif',
    'branding.fontHeading': 'Poppins, sans-serif',
    'branding.fontSizeBase': '16px',
    'branding.layoutVariant': 'comfortable',
    'branding.shadowStrength': 'medium',
  };

  const active = String(brandingData?.['branding.theme.active'] || 'classic').trim();
  const rawPresets = String(brandingData?.['branding.theme.presets'] || '').trim();
  if (!rawPresets) {
    return active === 'classic' ? fallbackClassic : {};
  }

  try {
    const parsed = JSON.parse(rawPresets);
    if (!Array.isArray(parsed)) return active === 'classic' ? fallbackClassic : {};
    const preset = parsed.find((p) => String(p?.id || '').trim() === active);
    if (preset?.values && typeof preset.values === 'object') return preset.values;
  } catch {}

  return active === 'classic' ? fallbackClassic : {};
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

/** Sets data-theme on the document root based on the saved colorMode setting. */
function applyColorMode(root, colorMode) {
  if (colorMode === 'dark') {
    root.setAttribute('data-theme', 'dark');
  } else if (colorMode === 'light') {
    root.setAttribute('data-theme', 'light');
  } else {
    // 'auto' → follow system preference
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  }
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
