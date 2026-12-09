import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { safeMediaSrc } from '../../utils/safeUrl';
import './SeoSettings.css';

type SeoField = {
  key: string;
  label: string;
  hint: string;
  rows: number;
  maxLength?: number;
};

const SEO_FIELDS: SeoField[] = [
  { key: 'seo.metaTitle', label: 'Meta-Titel', hint: 'Erscheint im Browser-Tab und in Suchergebnissen (50–60 Zeichen)', rows: 1, maxLength: 70 },
  { key: 'seo.metaDescription', label: 'Meta-Beschreibung', hint: 'Kurzbeschreibung in Suchmaschinen (150–160 Zeichen)', rows: 3, maxLength: 170 },
  { key: 'seo.keywords', label: 'Keywords', hint: 'Kommagetrennte Keywords (veraltet, aber einige Tools nutzen es noch)', rows: 1 },
  { key: 'seo.ogTitle', label: 'OG-Titel (Social Media)', hint: 'Titel beim Teilen in sozialen Netzwerken', rows: 1 },
  { key: 'seo.ogDescription', label: 'OG-Beschreibung (Social Media)', hint: 'Beschreibung beim Teilen in sozialen Netzwerken', rows: 2 },
  { key: 'seo.ogImage', label: 'OG-Bild URL', hint: 'URL zum Vorschau-Bild (mindestens 1200×630 px empfohlen)', rows: 1 },
  { key: 'seo.canonicalUrl', label: 'Kanonische URL', hint: 'Absolute URL der Seite (vermeidet Duplicate Content)', rows: 1 },
];

const SeoSettings: React.FC = () => {
  const { token } = useAuth() as any;
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [robotsIndex, setRobotsIndex] = useState(true);

  useEffect(() => { loadSettings(); }, []);

  const loadSettings = async () => {
    try {
      const res = await api.getSettingsByCategory(token, 'SEO') as any;
      const map: Record<string, string> = {};
      (res?.data || []).forEach((s: any) => { map[s.key] = s.value; });
      setSettings(map);
      setRobotsIndex((map['seo.robotsIndex'] ?? 'true') === 'true');
    } catch {
      setMessage('Fehler beim Laden');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (key: string, value: string) => setSettings((prev) => ({ ...prev, [key]: value }));

  const handleSave = async (key: string) => {
    setSaving((prev) => ({ ...prev, [key]: true }));
    try {
      await api.updateSetting(token, key, settings[key] ?? '');
      setMessage('Gespeichert');
      setTimeout(() => setMessage(''), 2500);
    } catch {
      setMessage('Fehler beim Speichern');
    } finally {
      setSaving((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleRobotsToggle = async (val: boolean) => {
    setRobotsIndex(val);
    setSaving((prev) => ({ ...prev, 'seo.robotsIndex': true }));
    try {
      await api.updateSetting(token, 'seo.robotsIndex', String(val));
      setMessage('Gespeichert');
      setTimeout(() => setMessage(''), 2500);
    } catch {
      setMessage('Fehler');
    } finally {
      setSaving((prev) => ({ ...prev, 'seo.robotsIndex': false }));
    }
  };

  const charCount = (key: string, max?: number) => {
    const len = (settings[key] || '').length;
    return { len, over: Boolean(max && len > max) };
  };

  if (loading) return <AdminLayout><div className="seo-page"><p>Laden...</p></div></AdminLayout>;

  return (
    <AdminLayout>
      <div className="seo-page">
        <h1>SEO-Einstellungen</h1>
        <p className="page-subtitle">Meta-Tags, Open Graph und Suchmaschinen-Konfiguration</p>

        {message && <div className="seo-message" data-testid="seo-message">{message}</div>}

        <div className="seo-section">
          <h2><i className="fas fa-search"></i> Google-Vorschau</h2>
          <div className="seo-google-preview">
            <div className="sgp-url">{settings['seo.canonicalUrl'] || 'https://deine-domain.de'}</div>
            <div className="sgp-title">{settings['seo.metaTitle'] || 'Seitentitel'}</div>
            <div className="sgp-desc">{settings['seo.metaDescription'] || 'Meta-Beschreibung erscheint hier...'}</div>
          </div>

          <div className="seo-og-preview">
            <div className="sop-header">
              {safeMediaSrc(settings['seo.ogImage']) ? (
                <img src={safeMediaSrc(settings['seo.ogImage'])} alt="OG" className="sop-image" />
              ) : (
                <div className="sop-image-placeholder"><i className="fas fa-image"></i></div>
              )}
            </div>
            <div className="sop-body">
              <div className="sop-domain">{(settings['seo.canonicalUrl'] || 'deine-domain.de').replace(/https?:\/\//, '').split('/')[0]}</div>
              <div className="sop-title">{settings['seo.ogTitle'] || settings['seo.metaTitle'] || 'OG-Titel'}</div>
              <div className="sop-desc">{settings['seo.ogDescription'] || settings['seo.metaDescription'] || 'OG-Beschreibung'}</div>
            </div>
          </div>
        </div>

        <div className="seo-section">
          <h2><i className="fas fa-code"></i> Meta-Tags</h2>
          {SEO_FIELDS.map((f) => {
            const { len, over } = charCount(f.key, f.maxLength);
            return (
              <div key={f.key} className="seo-field" data-testid={`seo-field-${f.key}`}>
                <div className="seo-field-label">
                  <label>{f.label}</label>
                  {f.maxLength && (
                    <span className={`seo-char-count ${over ? 'over' : ''}`}>{len}/{f.maxLength}</span>
                  )}
                </div>
                {f.rows > 1 ? (
                  <textarea
                    rows={f.rows}
                    value={settings[f.key] || ''}
                    onChange={(e) => handleChange(f.key, e.target.value)}
                    className={`seo-textarea ${over ? 'over-limit' : ''}`}
                    placeholder={f.hint}
                  />
                ) : (
                  <input
                    type="text"
                    value={settings[f.key] || ''}
                    onChange={(e) => handleChange(f.key, e.target.value)}
                    className="seo-input"
                    placeholder={f.hint}
                  />
                )}
                <div className="seo-field-footer">
                  <span className="seo-hint">{f.hint}</span>
                  <button
                    className="seo-save-btn"
                    onClick={() => handleSave(f.key)}
                    disabled={saving[f.key]}
                    data-testid={`save-${f.key}`}
                  >
                    <i className="fas fa-save"></i> {saving[f.key] ? 'Speichern...' : 'Speichern'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="seo-section">
          <h2><i className="fas fa-robot"></i> Suchmaschinen</h2>
          <div className="seo-robots">
            <div className="seo-robots-info">
              <strong>Indexierung erlauben</strong>
              <p>Steuert den <code>robots</code> Meta-Tag. Deaktivieren verhindert das Indexieren durch Suchmaschinen.</p>
            </div>
            <label className="seo-toggle">
              <input
                type="checkbox"
                checked={robotsIndex}
                onChange={(e) => handleRobotsToggle(e.target.checked)}
                data-testid="robots-toggle"
              />
              <span className="seo-toggle-slider"></span>
              <span className="seo-toggle-label">{robotsIndex ? 'Indexierung erlaubt' : 'Indexierung gesperrt'}</span>
            </label>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};

export default SeoSettings;
