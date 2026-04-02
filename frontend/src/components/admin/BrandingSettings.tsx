import React, { useState, useEffect, useMemo } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import api from '../../services/api';
import { TOP_THEME_TEMPLATES } from '../../config/themeTemplates';
import MediaPickerModal from './MediaPickerModal';
import './BrandingSettings.css';

type SettingsMap = Record<string, string>;
type ThemePreset = {
  id: string;
  label: string;
  description: string;
  values?: SettingsMap;
};

function BrandingSettings() {
  const { token } = useAuth();
  const { reload: reloadTheme, resolveAssetUrl } = useTheme();
  const [settings, setSettings] = useState<SettingsMap>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);
  const [logoBroken, setLogoBroken] = useState(false);
  const [faviconBroken, setFaviconBroken] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'logo' | 'favicon' | null>(null);

  const fontOptions = [
    { label: 'Inter (Google)', value: 'Inter, system-ui, sans-serif' },
    { label: 'Poppins (Google)', value: 'Poppins, sans-serif' },
    { label: 'Montserrat (Google)', value: 'Montserrat, sans-serif' },
    { label: 'Roboto (Google)', value: 'Roboto, sans-serif' },
    { label: 'Open Sans (Google)', value: 'Open Sans, sans-serif' },
    { label: 'Lato (Google)', value: 'Lato, sans-serif' },
    { label: 'Nunito (Google)', value: 'Nunito, sans-serif' },
    { label: 'Rubik (Google)', value: 'Rubik, sans-serif' },
    { label: 'Playfair Display (Google)', value: 'Playfair Display, serif' },
    { label: 'Merriweather (Google)', value: 'Merriweather, serif' },
    { label: 'Source Sans 3 (Google)', value: 'Source Sans 3, sans-serif' },
    { label: 'DM Sans (Google)', value: 'DM Sans, sans-serif' },
    { label: 'Work Sans (Google)', value: 'Work Sans, sans-serif' },
    { label: 'Raleway (Google)', value: 'Raleway, sans-serif' },
    { label: 'Fira Sans (Google)', value: 'Fira Sans, sans-serif' },
    { label: 'Oswald (Google)', value: 'Oswald, sans-serif' },
    { label: 'System UI', value: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
    { label: 'Serif', value: 'Georgia, "Times New Roman", serif' },
  ];

  const fontSizes = ['14px', '15px', '16px', '17px', '18px', '20px'];

  const themePresets = useMemo(() => {
    const mergeWithTopTemplates = (presets: ThemePreset[]) => {
      const byId = new Map<string, ThemePreset>();

      TOP_THEME_TEMPLATES.forEach((tpl) => {
        byId.set(String(tpl.id).trim(), tpl);
      });

      presets.forEach((preset) => {
        const id = String(preset?.id || '').trim();
        if (!id) return;
        byId.set(id, preset);
      });

      return Array.from(byId.values());
    };

    try {
      const raw = settings['branding.theme.presets'];
      const normalized = typeof raw === 'string' ? raw.replace(/^\s*"+|"+\s*$/g, '').replace(/\\"/g, '"') : raw;
      const parsed = normalized ? (JSON.parse(normalized) as ThemePreset[]) : [];
      return Array.isArray(parsed) && parsed.length > 0
        ? mergeWithTopTemplates(parsed)
        : TOP_THEME_TEMPLATES;
    } catch {
      return TOP_THEME_TEMPLATES;
    }
  }, [settings]);

  useEffect(() => {
    loadSettings();
  }, []);

  useEffect(() => {
    setLogoBroken(false);
    setFaviconBroken(false);
  }, [settings['branding.logoUrl'], settings['branding.faviconUrl']]);

  const loadSettings = async () => {
    try {
      const response = await api.getSettingsByCategory(token, 'BRANDING');
      if (response.success && response.data) {
        const settingsMap = {};
        response.data.forEach(item => {
          settingsMap[item.key] = item.value;
        });
        setSettings(settingsMap);
      }
    } catch (error) {
      console.error('Fehler beim Laden:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (key: string, value: string) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = async (key: string, explicitValue?: string) => {
    setSaving(true);
    setMessage('');

    try {
      const valueToSave = explicitValue ?? settings[key];
      await api.updateSetting(token, key, valueToSave);
      if (explicitValue !== undefined) {
        setSettings(prev => ({ ...prev, [key]: explicitValue }));
      }

      // Fallback-Text (branding.logoText) and header brand name must stay in sync
      if (key === 'branding.logoText') {
        await api.updateSetting(token, 'content.header.brand', valueToSave);
      }

      setMessage('✅ Gespeichert');
      setTimeout(() => setMessage(''), 3000);

      // Theme neu laden
      reloadTheme();
    } catch (error) {
      setMessage('❌ Fehler beim Speichern');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (file: File, type: 'logo' | 'favicon') => {
    const maxSize = 2 * 1024 * 1024;
    if (file.size > maxSize) {
      setMessage('❌ Datei ist zu groß (max. 2 MB)');
      return;
    }
    const isLogo = type === 'logo';
    if (isLogo) setUploadingLogo(true);
    else setUploadingFavicon(true);

    try {
      const response = await api.uploadAsset(token, file, type);
      if (response.success && response.data) {
        const url = response.data.url;
        const cacheBustedUrl = `${url}?t=${Date.now()}`;
        const key = isLogo ? 'branding.logoUrl' : 'branding.faviconUrl';
        if (isLogo) setLogoBroken(false);
        else setFaviconBroken(false);
        setSettings(prev => ({ ...prev, [key]: cacheBustedUrl }));
        setMessage(`✅ ${isLogo ? 'Logo' : 'Favicon'} hochgeladen`);
        setTimeout(() => setMessage(''), 3000);
        
        // Theme neu laden
        reloadTheme();
      }
    } catch (error) {
      setMessage(`❌ Upload fehlgeschlagen`);
    } finally {
      if (isLogo) setUploadingLogo(false);
      else setUploadingFavicon(false);
    }
  };

  const handleRemoveAsset = async (type: 'logo' | 'favicon') => {
    const key = type === 'logo' ? 'branding.logoUrl' : 'branding.faviconUrl';
    try {
      // Nur das Setting leeren – Datei bleibt in der Media Library erhalten
      await api.updateSetting(token, key, '');
      setSettings(prev => ({ ...prev, [key]: '' }));
      if (type === 'logo') setLogoBroken(false);
      else setFaviconBroken(false);
      setMessage(`✅ ${type === 'logo' ? 'Logo' : 'Favicon'} entfernt`);
      setTimeout(() => setMessage(''), 3000);
      reloadTheme();
    } catch {
      setMessage(`❌ ${type === 'logo' ? 'Logo' : 'Favicon'} konnte nicht entfernt werden`);
    }
  };



  const handlePickFromLibrary = async (url: string) => {
    if (!pickerTarget) return;
    const key = pickerTarget === 'logo' ? 'branding.logoUrl' : 'branding.faviconUrl';
    try {
      await api.updateSetting(token, key, url);
      setSettings(prev => ({ ...prev, [key]: url }));
      if (pickerTarget === 'logo') setLogoBroken(false);
      else setFaviconBroken(false);
      setMessage(`✅ ${pickerTarget === 'logo' ? 'Logo' : 'Favicon'} aus Media Library übernommen`);
      setTimeout(() => setMessage(''), 3000);
      reloadTheme();
    } catch {
      setMessage('❌ Fehler beim Übernehmen');
    } finally {
      setPickerTarget(null);
    }
  };

  const setThemeMode = async (mode: 'preset' | 'custom') => {
    setSaving(true);
    setMessage('');
    try {
      await api.updateSetting(token, 'branding.theme.mode', mode);
      setSettings((prev) => ({ ...prev, 'branding.theme.mode': mode }));
      setMessage(`✅ Theme-Modus auf ${mode === 'preset' ? 'Preset' : 'Custom'} gesetzt`);
      setTimeout(() => setMessage(''), 2500);
      reloadTheme();
    } catch {
      setMessage('❌ Theme-Modus konnte nicht gespeichert werden');
    } finally {
      setSaving(false);
    }
  };

  const applyThemePreset = async (preset: ThemePreset) => {
    if (!preset?.values) return;

    setSaving(true);
    setMessage('');

    try {
      const updates = {
        ...preset.values,
        'branding.theme.active': preset.id,
        'branding.theme.mode': 'preset',
      };

      for (const [key, value] of Object.entries(updates)) {
        // eslint-disable-next-line no-await-in-loop
        await api.updateSetting(token, key, value);
      }

      setSettings((prev) => ({ ...prev, ...updates }));
      setMessage(`✅ Theme \"${preset.label}\" aktiviert`);
      setTimeout(() => setMessage(''), 3000);
      reloadTheme();
    } catch (error) {
      setMessage('❌ Theme konnte nicht angewendet werden');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="branding-page">
          <p>Laden...</p>
        </div>
      </AdminLayout>
    );
  }

  const isCustomMode = (settings['branding.theme.mode'] || 'preset') === 'custom';
  const mediaOnlyMode = true;

  return (
    <AdminLayout>
      <div className="branding-page">
        <h1>Branding</h1>
        <p className="page-subtitle">Logo- und Favicon-Einstellungen</p>

        {message && <div className="save-message">{message}</div>}
        {!mediaOnlyMode && (
        <>
        <div className="settings-section">
          <h2><i className="fas fa-adjust"></i> Theme-Modus</h2>
          <div className="theme-mode-switch">
            <button className={`btn-mode ${!isCustomMode ? 'active' : ''}`} disabled={saving} onClick={() => setThemeMode('preset')}>Preset verwenden</button>
            <button className={`btn-mode ${isCustomMode ? 'active' : ''}`} disabled={saving} onClick={() => setThemeMode('custom')}>Individuell anpassen</button>
          </div>
        </div>

        {themePresets.length > 0 && !isCustomMode && (
          <div className="settings-section">
            <div className="section-header-row">
              <h2><i className="fas fa-swatchbook"></i> Theme-Auswahl</h2>
              {(() => {
                const activeId = (settings['branding.theme.active'] || '').trim();
                const activePreset = themePresets.find(p => String(p.id).trim() === activeId);
                return activePreset ? (
                  <button
                    className="btn-secondary btn-sm"
                    disabled={saving}
                    onClick={() => applyThemePreset(activePreset)}
                    title={`„${activePreset.label}" auf Preset-Standardwerte zurücksetzen`}
                  >
                    <i className="fas fa-undo-alt"></i> Zurücksetzen
                  </button>
                ) : null;
              })()}
            </div>
            <div className="theme-preset-grid">
              {themePresets.map((preset) => {
                const p = preset.values?.['branding.primaryColor'] || '#6366f1';
                const s = preset.values?.['branding.secondaryColor'] || '#8b5cf6';
                const a = preset.values?.['branding.accentColor'] || '#ec4899';
                const isActive = (settings['branding.theme.active'] || '').trim() === String(preset.id).trim();
                const fontName = (preset.values?.['branding.fontHeading'] || 'Sans-Serif').split(',')[0].trim();
                return (
                  <div key={preset.id} className={`theme-preset-card ${isActive ? 'active' : ''}`}>
                    {isActive && <div className="tpc-active-badge"><i className="fas fa-check"></i> Aktiv</div>}
                    {/* Mini Website Mockup */}
                    <div className="tpc-mockup">
                      <div className="tpcm-header" style={{ background: '#1e293b' }}>
                        <div className="tpcm-logo" style={{ background: p }}></div>
                        <div className="tpcm-nav"><span></span><span></span><span></span></div>
                      </div>
                      <div className="tpcm-hero" style={{ background: `linear-gradient(135deg, ${p}30, ${s}25)` }}>
                        <div className="tpcm-title" style={{ background: p + 'bb' }}></div>
                        <div className="tpcm-sub"></div>
                        <div className="tpcm-btn" style={{ background: p }}></div>
                      </div>
                      <div className="tpcm-sections">
                        <div className="tpcm-card" style={{ borderTopColor: p }}></div>
                        <div className="tpcm-card" style={{ borderTopColor: s }}></div>
                        <div className="tpcm-card" style={{ borderTopColor: a }}></div>
                      </div>
                      <div className="tpcm-footer" style={{ background: '#0f172a' }}></div>
                    </div>
                    {/* Info */}
                    <div className="tpc-body">
                      <div className="tpc-swatches">
                        <span style={{ background: p }} title="Primary"></span>
                        <span style={{ background: s }} title="Secondary"></span>
                        <span style={{ background: a }} title="Accent"></span>
                        <span className="tpc-font-badge">{fontName}</span>
                      </div>
                      <h3>{preset.label}</h3>
                      <p>{preset.description}</p>
                      <button
                        className={`tpc-btn ${isActive ? 'active' : ''}`}
                        disabled={saving || isActive}
                        onClick={() => applyThemePreset(preset)}
                        data-testid={`apply-preset-${preset.id}`}
                      >
                        {isActive ? <><i className="fas fa-check"></i> Aktiv</> : 'Anwenden'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}


        {isCustomMode && (
        <div className="settings-section">
          <div className="section-header-row">
            <h2><i className="fas fa-sliders-h"></i> Design-Tokens</h2>
            {(() => {
              const activeId = (settings['branding.theme.active'] || '').trim();
              const activePreset = themePresets.find(p => String(p.id).trim() === activeId);
              return activePreset ? (
                <button
                  className="btn-secondary btn-sm"
                  disabled={saving}
                  onClick={() => applyThemePreset(activePreset)}
                  title={`Alle Anpassungen verwerfen und „${activePreset.label}" wiederherstellen`}
                >
                  <i className="fas fa-undo-alt"></i> Auf „{activePreset.label}" zurücksetzen
                </button>
              ) : null;
            })()}
          </div>

          <div className="form-group">
            <label>Layout-Variante</label>
            <div className="dt-layout-options">
              {[
                { value: 'compact', label: 'Kompakt', icon: 'fa-compress' },
                { value: 'comfortable', label: 'Komfortabel', icon: 'fa-expand' },
                { value: 'spacious', label: 'Geräumig', icon: 'fa-expand-arrows-alt' },
              ].map(opt => (
                <button
                  key={opt.value}
                  className={`dt-option ${(settings['branding.layoutVariant'] || 'comfortable') === opt.value ? 'active' : ''}`}
                  onClick={() => handleSave('branding.layoutVariant', opt.value)}
                  disabled={saving}
                >
                  <i className={`fas ${opt.icon}`}></i>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label>Abschnittsabstand</label>
            <div className="dt-spacing-row">
              <input type="range" min="60" max="160" step="10"
                value={parseInt(settings['branding.sectionSpacing'] || '100', 10)}
                onChange={e => handleChange('branding.sectionSpacing', `${e.target.value}px`)}
                className="dt-range"
              />
              <span className="dt-range-val">{settings['branding.sectionSpacing'] || '100px'}</span>
              <button onClick={() => handleSave('branding.sectionSpacing')} className="btn-save" disabled={saving}>OK</button>
            </div>
          </div>

          <div className="form-group">
            <label>Container-Breite</label>
            <div className="field-with-action">
              <select
                value={settings['branding.containerMaxWidth'] || '1200px'}
                onChange={(e) => handleChange('branding.containerMaxWidth', e.target.value)}
              >
                {['960px', '1080px', '1200px', '1280px', '1440px'].map(v => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <button onClick={() => handleSave('branding.containerMaxWidth')} className="btn-save field-save-btn" disabled={saving}>Speichern</button>
            </div>
          </div>

          <div className="form-group">
            <label>Content-Abstand</label>
            <div className="field-with-action">
              <select
                value={settings['branding.contentGap'] || '2rem'}
                onChange={(e) => handleChange('branding.contentGap', e.target.value)}
              >
                {['1rem', '1.5rem', '2rem', '2.5rem', '3rem'].map(v => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <button onClick={() => handleSave('branding.contentGap')} className="btn-save field-save-btn" disabled={saving}>Speichern</button>
            </div>
          </div>

          <div className="form-group">
            <label>Card-Padding</label>
            <div className="field-with-action">
              <select
                value={settings['branding.cardPadding'] || '2.5rem'}
                onChange={(e) => handleChange('branding.cardPadding', e.target.value)}
              >
                {['1.5rem', '2rem', '2.5rem', '3rem'].map(v => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <button onClick={() => handleSave('branding.cardPadding')} className="btn-save field-save-btn" disabled={saving}>Speichern</button>
            </div>
          </div>

          <div className="form-group">
            <label>Ecken-Rundung (Border Radius)</label>
            <div className="dt-radius-options">
              {[
                { value: '0px', label: 'Scharf' },
                { value: '4px', label: 'Klein' },
                { value: '8px', label: 'Mittel' },
                { value: '15px', label: 'Standard' },
                { value: '20px', label: 'Groß' },
                { value: '50px', label: 'Pill' },
              ].map(opt => (
                <button
                  key={opt.value}
                  className={`dt-radius-btn ${(settings['branding.radiusBase'] || '15px') === opt.value ? 'active' : ''}`}
                  onClick={() => handleSave('branding.radiusBase', opt.value)}
                  disabled={saving}
                >
                  <div className="dt-radius-preview" style={{ borderRadius: opt.value }}></div>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label>Schattenstärke</label>
            <div className="dt-shadow-options">
              {[
                { value: 'soft', label: 'Sanft', shadow: '0 1px 4px rgba(0,0,0,0.07)' },
                { value: 'medium', label: 'Mittel', shadow: '0 4px 14px rgba(0,0,0,0.12)' },
                { value: 'strong', label: 'Stark', shadow: '0 8px 30px rgba(0,0,0,0.18)' },
              ].map(opt => (
                <button
                  key={opt.value}
                  className={`dt-shadow-btn ${(settings['branding.shadowStrength'] || 'medium') === opt.value ? 'active' : ''}`}
                  onClick={() => handleSave('branding.shadowStrength', opt.value)}
                  disabled={saving}
                >
                  <div className="dt-shadow-preview" style={{ boxShadow: opt.shadow }}></div>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        )}
        </>
        )}

        {/* Logo Upload */}
        <div className="settings-section">
          <h2><i className="fas fa-image"></i> Logo</h2>
          
          <div className="logo-preview">
            {settings['branding.logoUrl'] && !logoBroken ? (
              <img 
                src={resolveAssetUrl(settings['branding.logoUrl'])}
                alt="Logo" 
                className="preview-image"
                onError={() => setLogoBroken(true)}
              />
            ) : (
              <div className="preview-placeholder">Kein Logo verfügbar</div>
            )}
          </div>

          <div className="upload-area">
            <input
              type="file"
              id="logo-upload"
              accept="image/png,image/jpeg,image/svg+xml"
              onChange={(e) => e.target.files[0] && handleFileUpload(e.target.files[0], 'logo')}
              disabled={uploadingLogo}
              style={{ display: 'none' }}
            />
            <label htmlFor="logo-upload" className="btn-upload">
              {uploadingLogo ? 'Wird hochgeladen...' : 'Logo hochladen'}
            </label>
            <button
              type="button"
              className="btn-pick-library"
              onClick={() => setPickerTarget('logo')}
              title="Aus Media Library auswählen"
            >
              <i className="fas fa-photo-video"></i> Aus Bibliothek
            </button>
            <button
              type="button"
              className="btn-remove"
              onClick={() => handleRemoveAsset('logo')}
              disabled={!settings['branding.logoUrl']}
            >
              Logo entfernen
            </button>
            <p className="upload-hint">PNG, JPG oder SVG • Max. 2 MB</p>
          </div>

          <div className="form-group">
            <FieldWithSave
              label="Fallback-Text (wenn kein Logo vorhanden)"
              onSave={() => handleSave('branding.logoText')}
              saving={saving}
              control={(
                <input
                  type="text"
                  value={settings['branding.logoText'] || ''}
                  onChange={(e) => handleChange('branding.logoText', e.target.value)}
                  placeholder="z.B. CreativeSpace"
                />
              )}
            />
          </div>

          <div className="form-group">
            <FieldWithSave
              label="Logo/Text Anzeige"
              onSave={() => handleSave('branding.logoDisplay')}
              saving={saving}
              control={(
                <select
                  value={settings['branding.logoDisplay'] || 'both'}
                  onChange={(e) => handleChange('branding.logoDisplay', e.target.value)}
                >
                  <option value="logo">Nur Logo</option>
                  <option value="text">Nur Text</option>
                  <option value="both">Logo + Text</option>
                </select>
              )}
            />
          </div>

          <div className="form-group">
            <FieldWithSave
              label="Logo Position relativ zum Text"
              onSave={() => handleSave('branding.logoPosition')}
              saving={saving}
              control={(
                <select
                  value={settings['branding.logoPosition'] || 'left'}
                  onChange={(e) => handleChange('branding.logoPosition', e.target.value)}
                >
                  <option value="left">Links vom Text</option>
                  <option value="right">Rechts vom Text</option>
                  <option value="top">Oberhalb</option>
                  <option value="bottom">Unterhalb</option>
                </select>
              )}
            />
          </div>

          <div className="form-group">
            <FieldWithSave
              label="Logo Größe (px)"
              onSave={() => handleSave('branding.logoSize')}
              saving={saving}
              control={(
                <input
                  type="number"
                  min="16"
                  max="200"
                  value={settings['branding.logoSize'] || '42'}
                  onChange={(e) => handleChange('branding.logoSize', e.target.value)}
                />
              )}
            />
          </div>
        </div>

        {/* Favicon Upload */}
        <div className="settings-section">
          <h2><i className="fas fa-star"></i> Favicon</h2>
          
          <div className="favicon-preview">
            {settings['branding.faviconUrl'] && !faviconBroken ? (
              <img 
                src={resolveAssetUrl(settings['branding.faviconUrl'])}
                alt="Favicon" 
                className="preview-favicon"
                onError={() => setFaviconBroken(true)}
              />
            ) : (
              <div className="preview-placeholder">Kein Favicon verfügbar</div>
            )}
          </div>

          <div className="upload-area">
            <input
              type="file"
              id="favicon-upload"
              accept="image/x-icon,image/vnd.microsoft.icon,image/png,image/svg+xml"
              onChange={(e) => e.target.files[0] && handleFileUpload(e.target.files[0], 'favicon')}
              disabled={uploadingFavicon}
              style={{ display: 'none' }}
            />
            <label htmlFor="favicon-upload" className="btn-upload">
              {uploadingFavicon ? 'Wird hochgeladen...' : 'Favicon hochladen'}
            </label>
            <button
              type="button"
              className="btn-pick-library"
              onClick={() => setPickerTarget('favicon')}
              title="Aus Media Library auswählen"
            >
              <i className="fas fa-photo-video"></i> Aus Bibliothek
            </button>
            <button
              type="button"
              className="btn-remove"
              onClick={() => handleRemoveAsset('favicon')}
              disabled={!settings['branding.faviconUrl']}
            >
              Favicon entfernen
            </button>
            <p className="upload-hint">ICO, PNG oder SVG • 16x16 oder 32x32 px</p>
          </div>
        </div>

        <MediaPickerModal
          open={pickerTarget !== null}
          onClose={() => setPickerTarget(null)}
          onSelect={handlePickFromLibrary}
          title={pickerTarget === 'logo' ? 'Logo aus Media Library wählen' : 'Favicon aus Media Library wählen'}
          resolveAssetUrl={resolveAssetUrl}
        />

        {!mediaOnlyMode && isCustomMode && (<>
        {/* Farben */}
        <div className="settings-section">
          <h2><i className="fas fa-palette"></i> Farben</h2>
          
          <div className="color-grid">
            <ColorField
              label="Primärfarbe"
              value={settings['branding.primaryColor'] || '#6366f1'}
              onChange={(val) => handleChange('branding.primaryColor', val)}
              onSave={() => handleSave('branding.primaryColor')}
              saving={saving}
            />
            
            <ColorField
              label="Sekundärfarbe"
              value={settings['branding.secondaryColor'] || '#8b5cf6'}
              onChange={(val) => handleChange('branding.secondaryColor', val)}
              onSave={() => handleSave('branding.secondaryColor')}
              saving={saving}
            />
            
            <ColorField
              label="Akzentfarbe"
              value={settings['branding.accentColor'] || '#ec4899'}
              onChange={(val) => handleChange('branding.accentColor', val)}
              onSave={() => handleSave('branding.accentColor')}
              saving={saving}
            />
            
            <ColorField
              label="Hintergrundfarbe"
              value={settings['branding.backgroundColor'] || '#0f172a'}
              onChange={(val) => handleChange('branding.backgroundColor', val)}
              onSave={() => handleSave('branding.backgroundColor')}
              saving={saving}
            />
            
            <ColorField
              label="Oberflächenfarbe"
              value={settings['branding.surfaceColor'] || '#1e293b'}
              onChange={(val) => handleChange('branding.surfaceColor', val)}
              onSave={() => handleSave('branding.surfaceColor')}
              saving={saving}
            />
            
            <ColorField
              label="Textfarbe"
              value={settings['branding.textColor'] || '#f1f5f9'}
              onChange={(val) => handleChange('branding.textColor', val)}
              onSave={() => handleSave('branding.textColor')}
              saving={saving}
            />
          </div>
        </div>

        {/* Schriftarten */}
        <div className="settings-section">
          <h2><i className="fas fa-font"></i> Typografie</h2>
          
          <div className="form-group">
            <label>Haupt-Schriftart</label>
            <select
              value={settings['branding.fontFamily'] || ''}
              onChange={(e) => handleChange('branding.fontFamily', e.target.value)}
            >
              {fontOptions.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <button
              onClick={() => handleSave('branding.fontFamily')} 
              className="btn-save"
              disabled={saving}
            >
              Speichern
            </button>
          </div>

          <div className="form-group">
            <label>Überschriften-Schriftart</label>
            <select
              value={settings['branding.fontHeading'] || ''}
              onChange={(e) => handleChange('branding.fontHeading', e.target.value)}
            >
              {fontOptions.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <button
              onClick={() => handleSave('branding.fontHeading')} 
              className="btn-save"
              disabled={saving}
            >
              Speichern
            </button>
          </div>

          <div className="form-group">
            <label>Basis-Schriftgröße</label>
            <select
              value={settings['branding.fontSizeBase'] || '16px'}
              onChange={(e) => handleChange('branding.fontSizeBase', e.target.value)}
            >
              {fontSizes.map(size => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
            <button
              onClick={() => handleSave('branding.fontSizeBase')}
              className="btn-save"
              disabled={saving}
            >
              Speichern
            </button>
          </div>
        </div>
        </>) }
      </div>
    </AdminLayout>
  );
}

function ColorField({ label, value, onChange, onSave, saving }) {
  return (
    <div className="color-field">
      <label>{label}</label>
      <div className="color-input-group">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="color-picker"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="color-text"
          placeholder="#000000"
        />
        <button 
          onClick={onSave} 
          className="btn-save-small"
          disabled={saving}
        >
          <i className="fas fa-check"></i>
        </button>
      </div>
    </div>
  );
}

export default BrandingSettings;

function FieldWithSave({ label, control, onSave, saving }) {
  return (
    <>
      <label>{label}</label>
      <div className="field-with-action">
        {control}
        <button onClick={onSave} className="btn-save field-save-btn" disabled={saving}>Speichern</button>
      </div>
    </>
  );
}
