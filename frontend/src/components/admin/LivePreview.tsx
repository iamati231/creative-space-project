import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { TOP_THEME_TEMPLATES } from '../../config/themeTemplates';
import { byContentFlowOrder, getContentSection } from '../../utils/contentFlow';
import { looksLikeJson, tryParseJson } from '../../utils/translationUtils';
import './LivePreview.css';

const DEVICES = [
  { id: 'desktop', label: 'Desktop', icon: 'fa-desktop', width: '100%' },
  { id: 'tablet', label: 'Tablet', icon: 'fa-tablet-alt', width: '768px' },
  { id: 'mobile', label: 'Mobil', icon: 'fa-mobile-alt', width: '390px' },
];

const CSS_VARS = {
  'branding.primaryColor': '--primary-color-light',
  'branding.secondaryColor': '--secondary-color-light',
  'branding.accentColor': '--accent-color-light',
  'branding.fontFamily': '--font-family',
  'branding.fontHeading': '--font-heading',
  'branding.fontSizeBase': '--font-size-base',
  'branding.radiusBase': '--radius-base',
  'branding.sectionSpacing': '--section-spacing',
  'branding.headerSpacing': '--spacing-header',
  'branding.aboutSpacing': '--spacing-about',
  'branding.servicesSpacing': '--spacing-services',
  'branding.portfolioSpacing': '--spacing-portfolio',
  'branding.blogSpacing': '--spacing-blog',
  'branding.contactSpacing': '--spacing-contact',
  'branding.containerMaxWidth': '--container-max-width',
  'branding.contentGap': '--content-gap',
  'branding.cardPadding': '--card-padding',
};
const COLOR_KEYS = new Set(['branding.backgroundColor', 'branding.surfaceColor', 'branding.textColor']);

const SHADOW_MAP = {
  soft: '0 2px 8px rgba(0,0,0,0.06)',
  medium: '0 10px 30px rgba(0,0,0,0.1)',
  strong: '0 20px 40px rgba(0,0,0,0.18)',
};
const LAYOUT_TOKEN_MAP = {
  compact: { sectionSpacing: '80px', containerMaxWidth: '1080px', contentGap: '1.5rem', cardPadding: '2rem' },
  comfortable: { sectionSpacing: '100px', containerMaxWidth: '1200px', contentGap: '2rem', cardPadding: '2.5rem' },
  spacious: { sectionSpacing: '130px', containerMaxWidth: '1320px', contentGap: '2.75rem', cardPadding: '3rem' },
};

const FONT_OPTIONS = [
  { label: 'Inter', value: 'Inter, system-ui, sans-serif' },
  { label: 'Poppins', value: 'Poppins, sans-serif' },
  { label: 'Montserrat', value: 'Montserrat, sans-serif' },
  { label: 'Roboto', value: 'Roboto, sans-serif' },
  { label: 'Open Sans', value: 'Open Sans, sans-serif' },
  { label: 'DM Sans', value: 'DM Sans, sans-serif' },
  { label: 'Work Sans', value: 'Work Sans, sans-serif' },
  { label: 'Nunito', value: 'Nunito, sans-serif' },
  { label: 'Playfair Display', value: 'Playfair Display, serif' },
  { label: 'Merriweather', value: 'Merriweather, serif' },
  { label: 'Oswald', value: 'Oswald, sans-serif' },
  { label: 'Source Sans 3', value: 'Source Sans 3, sans-serif' },
];

function LivePreview() {
  const { token } = useAuth();
  const iframeRef = useRef(null);
  const [activeDevice, setActiveDevice] = useState('desktop');
  const [activeTab, setActiveTab] = useState('theme');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [presets, setPresets] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState(''); // persists until dismissed or next successful save
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [previewDark, setPreviewDark] = useState(false);
  const pendingRef = useRef<Record<string, string>>({});

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const [brandingRes, contentRes] = await Promise.all([
        api.getSettingsByCategory(token, 'BRANDING'),
        api.getSettingsByCategory(token, 'CONTENT'),
      ]);
      const map = {};
      (brandingRes?.data || []).forEach(s => { map[s.key] = s.value; });
      (contentRes?.data || []).forEach(s => { map[s.key] = s.value; });
      setSettings(map);

      try {
        const raw = map['branding.theme.presets'];
        const parsed = raw ? JSON.parse(raw) : [];
        setPresets(mergeAndOrderPresets(Array.isArray(parsed) ? parsed : []));
      } catch {
        setPresets(mergeAndOrderPresets([]));
      }

      if (!map['branding.theme.active']) {
        setSettings(prev => ({ ...prev, 'branding.theme.active': 'classic' }));
      }
      // Sync preview dark state with saved colorMode
      if (map['branding.colorMode'] === 'dark') setPreviewDark(true);
    } catch (e) {
      console.error(e);
    }
  };

  const applyIframeDarkMode = useCallback((dark: boolean) => {
    try {
      const iframe = iframeRef.current as any;
      if (iframe?.contentDocument) {
        iframe.contentDocument.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      }
    } catch {}
  }, []);

  const applyToIframe = useCallback((cssVar, value) => {
    try {
      const iframe = iframeRef.current;
      if (iframe && iframe.contentDocument) {
        iframe.contentDocument.documentElement.style.setProperty(cssVar, value);
      }
    } catch (e) {}
  }, []);

  const normalizeHex = (value, fallback) => {
    const raw = String(value || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase();
    }
    return fallback;
  };

  const hexToRgb = (hex) => {
    const normalized = normalizeHex(hex, '#000000');
    const num = parseInt(normalized.slice(1), 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  };

  const rgbToHex = ({ r, g, b }) => {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  };

  const mixHex = (hexA, hexB, ratio) => {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const t = Math.max(0, Math.min(1, ratio));
    return rgbToHex({
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t,
    });
  };

  const luminance = (hex) => {
    const { r, g, b } = hexToRgb(hex);
    const lin = [r, g, b].map((c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };

  const contrast = (a, b) => {
    const la = luminance(a);
    const lb = luminance(b);
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  };

  const ensureReadableText = (bg, preferred) => {
    const pref = normalizeHex(preferred, '#0f172a');
    if (contrast(bg, pref) >= 4.5) return pref;
    const white = '#f8fafc';
    const dark = '#0f172a';
    return contrast(bg, white) >= contrast(bg, dark) ? white : dark;
  };

  const applyThemeColorSet = useCallback((nextSettings) => {
    const bgLight      = normalizeHex(nextSettings['branding.backgroundColor'], '#f8fafc');
    const surfaceLight = normalizeHex(nextSettings['branding.surfaceColor'],     '#ffffff');
    const textPreferred = normalizeHex(nextSettings['branding.textColor'],       '#0f172a');
    const textLight    = ensureReadableText(bgLight, textPreferred);

    // Swap principle (matches ThemeContext):
    // dark bg  = light text color  (brand's dark/neutral tone)
    // dark text = light bg color   (brand's light/neutral tone)
    // dark surface: slightly elevated above dark bg (mix toward surfaceLight ~18%)
    const bgDark      = textLight;
    const textDark    = bgLight;
    const surfaceDark = mixHex(textLight, surfaceLight, 0.18); // 82% dark + 18% surface

    // Brand colors — lightened for dark-bg readability
    const primary   = normalizeHex(nextSettings['branding.primaryColor'],   '#6366f1');
    const secondary = normalizeHex(nextSettings['branding.secondaryColor'], '#8b5cf6');
    const accent    = normalizeHex(nextSettings['branding.accentColor'],    '#ec4899');

    applyToIframe('--brand-bg-light',        bgLight);
    applyToIframe('--brand-bg-dark',         bgDark);
    applyToIframe('--brand-surface-light',   surfaceLight);
    applyToIframe('--brand-surface-dark',    surfaceDark);
    applyToIframe('--brand-text-light',      textLight);
    applyToIframe('--brand-text-dark',       textDark);
    // Set -light and -dark variants; CSS theme.css switches --primary-color via data-theme
    applyToIframe('--primary-color-light',   primary);
    applyToIframe('--secondary-color-light', secondary);
    applyToIframe('--accent-color-light',    accent);
    applyToIframe('--primary-color-dark',    lightenForDarkPreview(primary,   bgDark));
    applyToIframe('--secondary-color-dark',  lightenForDarkPreview(secondary, bgDark));
    applyToIframe('--accent-color-dark',     lightenForDarkPreview(accent,    bgDark));
  }, [applyToIframe]);

  const applyLayoutTokens = useCallback((layout) => {
    const tokens = LAYOUT_TOKEN_MAP[layout] || LAYOUT_TOKEN_MAP.comfortable;
    applyToIframe('--section-spacing', tokens.sectionSpacing);
    applyToIframe('--container-max-width', tokens.containerMaxWidth);
    applyToIframe('--content-gap', tokens.contentGap);
    applyToIframe('--card-padding', tokens.cardPadding);
  }, [applyToIframe]);

  const handleChange = (key, value) => {
    const nextSettings = { ...settings, [key]: value };
    setSettings(nextSettings);
    pendingRef.current[key] = value;
    if (COLOR_KEYS.has(key)) {
      applyThemeColorSet(nextSettings);
    } else if (CSS_VARS[key]) {
      applyToIframe(CSS_VARS[key], value);
    }
    if (key === 'branding.layoutVariant') {
      try {
        const iframe = iframeRef.current;
        if (iframe?.contentDocument) {
          iframe.contentDocument.documentElement.setAttribute('data-layout', value);
        }
      } catch {}
      applyLayoutTokens(value);
    }
    if (key === 'branding.shadowStrength') {
      applyToIframe('--card-shadow', SHADOW_MAP[value] || SHADOW_MAP.medium);
    }
    if (key === 'branding.colorMode') {
      const dark = value === 'dark';
      setPreviewDark(dark);
      applyIframeDarkMode(dark);
    }
  };

  const handleIframeLoad = () => {
    setIframeLoaded(true);
    applyThemeColorSet(settings);
    // Apply color mode (dark/light) to the iframe preview
    applyIframeDarkMode(previewDark);
    // Apply all current settings to iframe
    Object.entries(settings).forEach(([key, value]) => {
      if (COLOR_KEYS.has(key)) return;
      if (CSS_VARS[key]) applyToIframe(CSS_VARS[key], value);
      if (key === 'branding.layoutVariant') {
        try { iframeRef.current?.contentDocument?.documentElement?.setAttribute('data-layout', value); } catch {}
      }
      if (key === 'branding.shadowStrength') {
        applyToIframe('--card-shadow', SHADOW_MAP[value as keyof typeof SHADOW_MAP] || SHADOW_MAP.medium);
      }
    });
    applyLayoutTokens(settings['branding.layoutVariant'] || 'comfortable');
  };

  const handleSave = async (key) => {
    if (!settings[key] && settings[key] !== '') return;
    const value = settings[key];
    if (looksLikeJson(value) && !tryParseJson(value)) {
      setMessage(`Ungültiges JSON in "${key}" – nicht gespeichert`);
      setTimeout(() => setMessage(''), 3000);
      return;
    }
    setSaving(true);
    try {
      await api.updateSetting(token, key, settings[key]);
      setMessage('Gespeichert');
      setSaveError('');
      setTimeout(() => setMessage(''), 2000);
    } catch (e) {
      setSaveError(`Fehler beim Speichern von "${key}" – Änderung ist nur in der Vorschau sichtbar, nicht gespeichert.`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAll = async () => {
    const keys = Object.keys(pendingRef.current);
    if (!keys.length) return;
    const invalidKey = keys.find((key) => looksLikeJson(settings[key]) && !tryParseJson(settings[key]));
    if (invalidKey) {
      setMessage(`Ungültiges JSON in "${invalidKey}" – Speichern abgebrochen`);
      setTimeout(() => setMessage(''), 3000);
      return;
    }
    setSaving(true);
    try {
      await Promise.all(keys.map(key => api.updateSetting(token, key, settings[key])));
      pendingRef.current = {};
      setMessage('Alle Änderungen gespeichert!');
      setSaveError('');
      setTimeout(() => setMessage(''), 2500);
      setIframeKey(k => k + 1); // Reload iframe to get fresh data
    } catch (e) {
      setSaveError('Fehler beim Speichern – Änderungen sind nur in der Vorschau sichtbar, nicht gespeichert. Bitte erneut versuchen.');
    } finally {
      setSaving(false);
    }
  };

  const COLOR_PRESET_KEYS = [
    'branding.primaryColor',
    'branding.secondaryColor',
    'branding.accentColor',
    'branding.backgroundColor',
    'branding.surfaceColor',
    'branding.textColor',
  ];

  /** Resets only the 6 color keys of the active preset — leaves tokens untouched. */
  const resetPresetColors = async (preset) => {
    if (!preset?.values) return;
    setSaving(true);
    try {
      const colorUpdates: Record<string, string> = {};
      COLOR_PRESET_KEYS.forEach(key => {
        if (preset.values[key]) colorUpdates[key] = preset.values[key];
      });
      if (!Object.keys(colorUpdates).length) return;
      setSettings(prev => ({ ...prev, ...colorUpdates }));
      applyThemeColorSet({ ...settings, ...colorUpdates });
      COLOR_PRESET_KEYS.forEach(key => {
        if (colorUpdates[key] && CSS_VARS[key]) applyToIframe(CSS_VARS[key], colorUpdates[key]);
      });
      await Promise.all(Object.entries(colorUpdates).map(([k, v]) => api.updateSetting(token, k, v)));
      setMessage(`Farben auf „${preset.label}" zurückgesetzt`);
      setTimeout(() => setMessage(''), 2500);
    } catch {
      setMessage('Fehler beim Zurücksetzen');
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = async (preset) => {
    if (!preset?.values) return;
    setSaving(true);
    try {
      const updates: Record<string, string> = {
        ...(preset.values || {}),
        'branding.theme.active': String(preset.id),
        'branding.theme.mode': 'preset',
      };
      setSettings(prev => ({ ...prev, ...updates }));
      Object.entries(updates).forEach(([key, value]) => {
        pendingRef.current[key] = value;
        if (COLOR_KEYS.has(key)) {
          applyThemeColorSet({ ...settings, ...updates });
        } else if (CSS_VARS[key]) {
          applyToIframe(CSS_VARS[key], value);
        }
        if (key === 'branding.layoutVariant') {
          try { iframeRef.current?.contentDocument?.documentElement?.setAttribute('data-layout', value); } catch {}
          applyLayoutTokens(value);
        }
        if (key === 'branding.shadowStrength') {
          applyToIframe('--card-shadow', SHADOW_MAP[value as keyof typeof SHADOW_MAP] || SHADOW_MAP.medium);
        }
      });
      await Promise.all(Object.entries(updates).map(([key, value]) => api.updateSetting(token, key, value)));
      pendingRef.current = {};
      setMessage(`Theme "${preset.label}" angewendet`);
      setSaveError('');
      setTimeout(() => setMessage(''), 2500);
      setIframeKey(k => k + 1);
    } catch (e) {
      setSaveError(`Fehler beim Anwenden von "${preset.label}" – Vorschau zeigt evtl. ungespeicherte Werte.`);
    } finally {
      setSaving(false);
    }
  };

  const currentDevice = DEVICES.find(d => d.id === activeDevice);

  return (
    <div className="lp-root">
      {/* Top Toolbar */}
      <div className="lp-toolbar">
        <Link to="/admin/dashboard" className="lp-back" data-testid="lp-back-btn">
          <i className="fas fa-arrow-left"></i>
          <span>Admin</span>
        </Link>
        <div className="lp-title">
          <i className="fas fa-eye"></i>
          Live Preview Editor
        </div>
        <div className="lp-device-switch">
          {DEVICES.map(d => (
            <button
              key={d.id}
              className={`lp-device-btn ${activeDevice === d.id ? 'active' : ''}`}
              onClick={() => setActiveDevice(d.id)}
              title={d.label}
              data-testid={`lp-device-${d.id}`}
            >
              <i className={`fas ${d.icon}`}></i>
            </button>
          ))}
          <div className="lp-device-divider" />
          <button
            className={`lp-device-btn${previewDark ? ' active' : ''}`}
            title={previewDark ? 'Light Mode Vorschau' : 'Dark Mode Vorschau'}
            data-testid="lp-dark-toggle"
            onClick={() => {
              const next = !previewDark;
              setPreviewDark(next);
              applyIframeDarkMode(next);
            }}
          >
            <i className={`fas fa-${previewDark ? 'sun' : 'moon'}`}></i>
          </button>
        </div>
        <div className="lp-actions">
          {saveError && (
            <span className="lp-message lp-message-error" data-testid="lp-save-error">
              <i className="fas fa-exclamation-triangle"></i> {saveError}
              <button
                type="button"
                className="lp-message-dismiss"
                onClick={() => setSaveError('')}
                aria-label="Fehlermeldung schließen"
              >
                ×
              </button>
            </span>
          )}
          {message && <span className="lp-message">{message}</span>}
          <button
            className="lp-save-btn"
            onClick={handleSaveAll}
            disabled={saving}
            data-testid="lp-save-all-btn"
          >
            <i className="fas fa-save"></i>
            {saving ? 'Speichern...' : 'Alles speichern'}
          </button>
        </div>
      </div>

      <div className="lp-body">
        {/* Left Panel */}
        <div className="lp-panel">
          <div className="lp-tabs">
            <button
              className={`lp-tab ${activeTab === 'theme' ? 'active' : ''}`}
              onClick={() => setActiveTab('theme')}
              data-testid="lp-tab-theme"
            >
              <i className="fas fa-palette"></i> Theme
            </button>
            <button
              className={`lp-tab ${activeTab === 'colors' ? 'active' : ''}`}
              onClick={() => setActiveTab('colors')}
              data-testid="lp-tab-colors"
            >
              <i className="fas fa-fill-drip"></i> Farben
            </button>
            <button
              className={`lp-tab ${activeTab === 'tokens' ? 'active' : ''}`}
              onClick={() => setActiveTab('tokens')}
              data-testid="lp-tab-tokens"
            >
              <i className="fas fa-sliders-h"></i> Tokens
            </button>
            <button
              className={`lp-tab ${activeTab === 'content' ? 'active' : ''}`}
              onClick={() => setActiveTab('content')}
              data-testid="lp-tab-content"
            >
              <i className="fas fa-file-alt"></i> Inhalt
            </button>
          </div>

          <div className="lp-panel-content">
            {activeTab === 'theme' && (
              <ThemeTab presets={presets} settings={settings} onApplyPreset={applyPreset} onResetColors={resetPresetColors} saving={saving} />
            )}
            {activeTab === 'colors' && (
              <ColorsTab settings={settings} onChange={handleChange} onSave={handleSave} saving={saving} />
            )}
            {activeTab === 'tokens' && (
              <TokensTab settings={settings} onChange={handleChange} onSave={handleSave} saving={saving} />
            )}
            {activeTab === 'content' && (
              <ContentTab settings={settings} onChange={handleChange} onSave={handleSave} saving={saving} />
            )}
          </div>
        </div>

        {/* Right: Preview */}
        <div className="lp-preview-area">
          <div className="lp-preview-header">
            <span className="lp-preview-label">
              <i className="fas fa-globe"></i>
              Live Vorschau – {currentDevice?.label}
            </span>
            <button className="lp-reload-btn" onClick={() => setIframeKey(k => k + 1)} title="Neu laden">
              <i className="fas fa-sync-alt"></i>
            </button>
          </div>
          <div className="lp-preview-frame-wrapper">
            <div
              className="lp-preview-frame"
              style={{ width: currentDevice?.width, transition: 'width 0.3s ease' }}
            >
              {!iframeLoaded && (
                <div className="lp-loading">
                  <div className="lp-spinner"></div>
                  <p>Vorschau lädt...</p>
                </div>
              )}
              <iframe
                key={iframeKey}
                ref={iframeRef}
                src="/"
                title="Live Preview"
                className="lp-iframe"
                onLoad={handleIframeLoad}
                data-testid="live-preview-iframe"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ThemeTab({ presets, settings, onApplyPreset, onResetColors, saving }) {
  const activeId = settings['branding.theme.active'] || 'classic';
  const activePreset = presets.find(p => String(p.id) === String(activeId));

  return (
    <div className="lp-section">
      <div className="lp-theme-tab-header">
        <h3 className="lp-section-title" style={{ margin: 0 }}>
          <i className="fas fa-swatchbook"></i> Theme Presets
        </h3>
        {activePreset && (
          <button
            className="lp-reset-btn"
            onClick={() => onResetColors(activePreset)}
            disabled={saving}
            title={`Nur Farben von „${activePreset.label}" zurücksetzen`}
          >
            <i className="fas fa-undo-alt"></i> Farben zurücksetzen
          </button>
        )}
      </div>
      <p className="lp-section-desc">
        Klick auf ein Preset um es sofort anzuwenden.
        {activePreset && <> Aktiv: <strong>{activePreset.label}</strong></>}
      </p>
      <div className="lp-preset-grid">
        {presets.map(preset => (
          <div
            key={preset.id}
            className={`lp-preset-card ${activeId === preset.id ? 'active' : ''}`}
            onClick={() => !saving && onApplyPreset(preset)}
            data-testid={`lp-preset-${preset.id}`}
          >
            <div className="lp-preset-colors">
              <span style={{ background: preset.values?.['branding.primaryColor'] }} />
              <span style={{ background: preset.values?.['branding.secondaryColor'] }} />
              <span style={{ background: preset.values?.['branding.accentColor'] }} />
            </div>
            <div className="lp-preset-info">
              <strong>{preset.label}</strong>
              <p>{preset.description}</p>
            </div>
            {activeId === preset.id && (
              <div className="lp-preset-active-badge">
                <i className="fas fa-check"></i>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ColorsTab({ settings, onChange, onSave, saving }) {
  const colorDefaults: Record<string, string> = {
    'branding.primaryColor': '#6366f1',
    'branding.secondaryColor': '#8b5cf6',
    'branding.accentColor': '#ec4899',
    'branding.backgroundColor': '#f8fafc',
    'branding.surfaceColor': '#ffffff',
    'branding.textColor': '#0f172a',
  };
  const colorFields = [
    { key: 'branding.primaryColor', label: 'Primärfarbe' },
    { key: 'branding.secondaryColor', label: 'Sekundärfarbe' },
    { key: 'branding.accentColor', label: 'Akzentfarbe' },
    { key: 'branding.backgroundColor', label: 'Hintergrundfarbe' },
    { key: 'branding.surfaceColor', label: 'Surface-Farbe' },
    { key: 'branding.textColor', label: 'Textfarbe' },
  ];

  return (
    <div>
      <div className="lp-section">
        <h3 className="lp-section-title"><i className="fas fa-palette"></i> Farben</h3>
        {colorFields.map(f => (
          <div key={f.key} className="lp-field">
            <label>{f.label}</label>
            <div className="lp-color-row">
              <input
                type="color"
                value={settings[f.key] || colorDefaults[f.key] || '#6366f1'}
                onChange={e => onChange(f.key, e.target.value)}
                className="lp-color-picker"
              />
              <input
                type="text"
                value={settings[f.key] || ''}
                onChange={e => onChange(f.key, e.target.value)}
                className="lp-color-text"
                placeholder={colorDefaults[f.key] || '#6366f1'}
              />
              <button className="lp-mini-save" onClick={() => onSave(f.key)} disabled={saving}>
                <i className="fas fa-check"></i>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TokensTab({ settings, onChange, onSave, saving }) {
  const generalFields = [
    { key: 'branding.colorMode', label: 'Farbmodus', options: ['auto', 'light', 'dark'],
      hint: 'auto = Systemeinstellung · light = immer hell · dark = immer dunkel' },
    { key: 'branding.layoutVariant', label: 'Layout', options: ['compact', 'comfortable', 'spacious'] },
    { key: 'branding.containerMaxWidth', label: 'Container-Breite', options: ['960px', '1080px', '1200px', '1280px', '1440px'] },
    { key: 'branding.contentGap', label: 'Content-Abstand', options: ['1rem', '1.5rem', '2rem', '2.5rem', '3rem'] },
    { key: 'branding.cardPadding', label: 'Card-Padding', options: ['1.5rem', '2rem', '2.5rem', '3rem'] },
    { key: 'branding.sectionSpacing', label: 'Abschnittsabstand', options: ['60px', '80px', '100px', '120px', '140px', '160px'] },
    { key: 'branding.radiusBase', label: 'Ecken-Rundung', options: ['0px', '4px', '8px', '15px', '20px', '50px'] },
    { key: 'branding.shadowStrength', label: 'Schatten', options: ['soft', 'medium', 'strong'] },
    { key: 'branding.fontFamily', label: 'Hauptschrift', type: 'font' },
    { key: 'branding.fontHeading', label: 'Überschrift-Schrift', type: 'font' },
    { key: 'branding.fontSizeBase', label: 'Schriftgröße', options: ['14px', '15px', '16px', '17px', '18px', '20px'] },
  ];

  const sectionFields = [
    { key: 'branding.headerSpacing', label: 'Header Abstand', options: ['0.8rem', '1rem', '1.2rem', '1.5rem', '1.8rem'] },
    { key: 'branding.aboutSpacing', label: 'About Abstand', options: ['60px', '80px', '100px', '120px', '140px', '160px'] },
    { key: 'branding.servicesSpacing', label: 'Services Abstand', options: ['60px', '80px', '100px', '120px', '140px', '160px'] },
    { key: 'branding.portfolioSpacing', label: 'Portfolio Abstand', options: ['60px', '80px', '100px', '120px', '140px', '160px'] },
    { key: 'branding.blogSpacing', label: 'Blog Abstand', options: ['60px', '80px', '100px', '120px', '140px', '160px'] },
    { key: 'branding.contactSpacing', label: 'Kontakt Abstand', options: ['60px', '80px', '100px', '120px', '140px', '160px'] },
  ];

  return (
    <div className="lp-section">
      <h3 className="lp-section-title"><i className="fas fa-sliders-h"></i> Design Tokens</h3>
      <p className="lp-section-desc">Allgemeine Tokens</p>
      {generalFields.map((f: any) => (
        <div key={f.key} className="lp-field">
          <label>{f.label}</label>
          <div className="lp-row">
            {f.type === 'font' ? (
              <select value={settings[f.key] || ''} onChange={e => onChange(f.key, e.target.value)} className="lp-select">
                {FONT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <select value={settings[f.key] || ''} onChange={e => onChange(f.key, e.target.value)} className="lp-select">
                {(f.options || []).map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            )}
            <button className="lp-mini-save" onClick={() => onSave(f.key)} disabled={saving}>
              <i className="fas fa-check"></i>
            </button>
          </div>
          {f.hint && <p className="lp-field-hint">{f.hint}</p>}
        </div>
      ))}

      <p className="lp-section-desc" style={{ marginTop: '1rem' }}>Section-basierte Tokens</p>
      {sectionFields.map(f => (
        <div key={f.key} className="lp-field">
          <label>{f.label}</label>
          <div className="lp-row">
            <select value={settings[f.key] || ''} onChange={e => onChange(f.key, e.target.value)} className="lp-select">
              {(f.options || []).map(v => <option key={v} value={v}>{v}</option>)}
            </select>
            <button className="lp-mini-save" onClick={() => onSave(f.key)} disabled={saving}>
              <i className="fas fa-check"></i>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function ContentTab({ settings, onChange, onSave, saving }) {
  const [query, setQuery] = useState('');
  const keys = Object.keys(settings)
    .filter((k) => k.startsWith('content.'))
    .filter((k) => k.toLowerCase().includes(query.toLowerCase()))
    .sort(byContentFlowOrder);

  const groups = keys.reduce<Record<string, string[]>>((acc, key) => {
    const section = getContentSection(key);
    if (!acc[section]) acc[section] = [];
    acc[section].push(key);
    return acc;
  }, {});

  const orderedGroups = Object.entries(groups).sort(([sectionA], [sectionB]) =>
    byContentFlowOrder(`content.${sectionA}`, `content.${sectionB}`)
  );

  const smartRows = (value) => {
    const str = String(value ?? '');
    if (str.includes('\n') || str.length > 120 || str.trim().startsWith('{') || str.trim().startsWith('[')) return 4;
    return 1;
  };

  const prettyLabel = (key) => key.replace(/^content\./, '').replace(/\./g, ' › ');

  return (
    <div className="lp-section">
      <h3 className="lp-section-title"><i className="fas fa-edit"></i> Schnellbearbeitung</h3>
      <p className="lp-section-desc">Alle Content-Keys bearbeiten und pro Feld speichern.</p>

      <input
        className="lp-input"
        placeholder="Content-Key suchen… (z.B. hero, footer, contact)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ marginBottom: '0.8rem' }}
      />

      {orderedGroups.map(([section, sectionKeys]) => (
        <div key={section} className="lp-content-group">
          <h4 className="lp-content-group-title">{section.toUpperCase()}</h4>
          {sectionKeys.map((key) => {
            const rows = smartRows(settings[key]);
            return (
              <div key={key} className="lp-field">
                <label>{prettyLabel(key)}</label>
                {rows > 1 ? (
                  <textarea
                    rows={rows}
                    value={settings[key] || ''}
                    onChange={e => onChange(key, e.target.value)}
                    className="lp-textarea"
                  />
                ) : (
                  <input
                    type="text"
                    value={settings[key] || ''}
                    onChange={e => onChange(key, e.target.value)}
                    className="lp-input"
                  />
                )}
                <button className="lp-save-field-btn" onClick={() => onSave(key)} disabled={saving}>
                  <i className="fas fa-save"></i> Speichern
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export default LivePreview;

/**
 * Lightens a hex color until it guarantees WCAG AA contrast (4.5:1) against
 * a typical dark background. Iteratively mixes toward #f8fafc.
 */
function lightenForDarkPreview(hex: string, darkBgHex: string | null = null): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;

  const toLinear = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const calcLum = (r: number, g: number, b: number) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastRatio = (l1: number, l2: number) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  // Use actual dark bg luminance if available, otherwise conservative estimate
  let darkBgLum = 0.025;
  if (darkBgHex) {
    const dc = darkBgHex.replace('#', '');
    if (dc.length === 6) {
      darkBgLum = calcLum(parseInt(dc.slice(0, 2), 16), parseInt(dc.slice(2, 4), 16), parseInt(dc.slice(4, 6), 16));
    }
  }

  if (contrastRatio(calcLum(r, g, b), darkBgLum) >= 4.5) return hex; // already passes AA

  // Iteratively mix toward #f8fafc (20 steps = 5% increments)
  const tr = 248, tg = 250, tb = 252;
  for (let step = 1; step <= 20; step++) {
    const t = step / 20;
    const nr = Math.round(r + (tr - r) * t);
    const ng = Math.round(g + (tg - g) * t);
    const nb = Math.round(b + (tb - b) * t);
    if (contrastRatio(calcLum(nr, ng, nb), darkBgLum) >= 4.5) {
      return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
    }
  }
  return '#f8fafc'; // guaranteed-readable fallback
}

function mergeAndOrderPresets(storedPresets: any[]) {
  const byId = new Map<string, any>();
  TOP_THEME_TEMPLATES.forEach((preset) => byId.set(String(preset.id).trim(), preset));
  storedPresets.forEach((preset) => {
    const id = String(preset?.id || '').trim();
    if (!id) return;
    byId.set(id, preset);
  });

  const merged = Array.from(byId.values());
  merged.sort((a, b) => {
    if (a.id === 'classic') return -1;
    if (b.id === 'classic') return 1;
    return String(a.label || '').localeCompare(String(b.label || ''));
  });
  return merged;
}
