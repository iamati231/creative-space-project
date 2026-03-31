import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import {
  collectStringLeaves,
  formatJsonIfPossible,
  normalizeValueForStorage,
  setLeafValue,
  tryParseJson,
} from '../../utils/translationUtils';
import './ContentEditor.css';

function ContentEditor() {
  const { token } = useAuth();
  const [baseSettings, setBaseSettings] = useState([]);
  const [translationsByLang, setTranslationsByLang] = useState({});
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [settingsResponse, allTranslationsResponse] = await Promise.all([
        api.getSettingsByCategory(token, 'CONTENT'),
        api.getAllTranslations(token),
      ]);

      const settings = settingsResponse?.data || [];
      const byLang = normalizeTranslationsByLang(allTranslationsResponse?.data || {});

      setBaseSettings(settings);
      setTranslationsByLang(byLang);
      setDrafts(buildDrafts(settings, byLang));
    } catch (error) {
      console.error('Fehler beim Laden:', error);
      setMessage('❌ Laden fehlgeschlagen');
    } finally {
      setLoading(false);
    }
  };

  const handleDraftChange = (key, lang, value) => {
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [lang]: value,
      },
    }));
  };

  const handleSave = async (key, lang) => {
    setSaving(true);
    try {
      const value = drafts[key]?.[lang] ?? '';
      if (lang === 'de') {
        const normalized = normalizeValueForStorage(value);
        await api.updateSetting(token, key, normalized);
        setBaseSettings((prev) => prev.map((s) => (s.key === key ? { ...s, value: normalized } : s)));
      } else {
        await saveLanguageValue(key, value, lang);
      }

      setMessage(`✅ ${lang.toUpperCase()} gespeichert`);
      setTimeout(() => setMessage(''), 2500);
    } catch (error) {
      console.error(error);
      setMessage(`❌ ${lang.toUpperCase()} konnte nicht gespeichert werden`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async (key) => {
    setSaving(true);
    try {
      const value = normalizeValueForStorage(drafts[key]?.de ?? '');
      await api.saveSettingDraft(token, key, value);
      setMessage('📝 Draft gespeichert');
      setTimeout(() => setMessage(''), 2000);
    } catch (error) {
      setMessage('❌ Draft konnte nicht gespeichert werden');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishDraft = async (key) => {
    setSaving(true);
    try {
      await api.publishSettingDraft(token, key);
      await loadInitialData();
      setMessage('🚀 Draft veröffentlicht');
      setTimeout(() => setMessage(''), 2200);
    } catch (error) {
      setMessage('❌ Draft veröffentlichen fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  const saveLanguageValue = async (key, rawValue, lang) => {
    const normalizedValue = normalizeValueForStorage(rawValue);

    await api.saveTranslation(token, {
      key,
      langCode: lang,
      value: normalizedValue,
      category: 'CONTENT',
    });

    const parsed = tryParseJson(normalizedValue);
    if (parsed && typeof parsed === 'object') {
      const leaves = collectStringLeaves(parsed);
      for (const leaf of leaves) {
        await api.saveTranslation(token, {
          key: `${key}.${leaf.path}`,
          langCode: lang,
          value: leaf.value,
          category: 'CONTENT',
        });
      }
    }

    setTranslationsByLang((prev) => ({
      ...prev,
      [lang]: {
        ...prev[lang],
        [key]: normalizedValue,
      },
    }));
  };

  const handleAutoTranslate = async (key, sourceLang, targetLang) => {
    setSaving(true);
    setMessage(`🔄 Übersetze ${sourceLang.toUpperCase()} → ${targetLang.toUpperCase()}...`);

    try {
      const sourceValue = drafts[key]?.[sourceLang] || '';
      const sourceNormalized = normalizeValueForStorage(sourceValue);
      const parsed = tryParseJson(sourceNormalized);

      if (parsed && typeof parsed === 'object') {
        const translated = JSON.parse(JSON.stringify(parsed));
        const leaves = collectStringLeaves(parsed);

        for (const leaf of leaves) {
          const leafKey = `${key}.${leaf.path}`;
          await api.saveTranslation(token, {
            key: leafKey,
            langCode: sourceLang,
            value: leaf.value,
            category: 'CONTENT',
          });

          const response = await api.autoTranslate(token, {
            key: leafKey,
            sourceLang,
            targetLang,
            category: 'CONTENT',
          });

          if (response?.data?.value) {
            setLeafValue(translated, leaf.path, response.data.value);
          }
        }

        const targetValue = JSON.stringify(translated, null, 2);
        if (targetLang === 'de') {
          const normalizedTarget = normalizeValueForStorage(targetValue);
          await api.updateSetting(token, key, normalizedTarget);
          setBaseSettings((prev) => prev.map((s) => (s.key === key ? { ...s, value: normalizedTarget } : s)));
          setDrafts((prev) => ({
            ...prev,
            [key]: {
              ...prev[key],
              de: formatJsonIfPossible(normalizedTarget),
            },
          }));
        } else {
          await saveLanguageValue(key, targetValue, targetLang);
        }
        handleDraftChange(key, targetLang, targetValue);
      } else {
        await api.saveTranslation(token, {
          key,
          langCode: sourceLang,
          value: sourceNormalized,
          category: 'CONTENT',
        });

        const response = await api.autoTranslate(token, {
          key,
          sourceLang,
          targetLang,
          category: 'CONTENT',
        });

        const targetValue = response?.data?.value || '';
        if (targetLang === 'de') {
          const normalizedTarget = normalizeValueForStorage(targetValue);
          await api.updateSetting(token, key, normalizedTarget);
          setBaseSettings((prev) => prev.map((s) => (s.key === key ? { ...s, value: normalizedTarget } : s)));
          setDrafts((prev) => ({
            ...prev,
            [key]: {
              ...prev[key],
              de: formatJsonIfPossible(normalizedTarget),
            },
          }));
        } else {
          await saveLanguageValue(key, targetValue, targetLang);
        }
        handleDraftChange(key, targetLang, targetValue);
      }

      setMessage(`✅ ${sourceLang.toUpperCase()} → ${targetLang.toUpperCase()} abgeschlossen`);
      setTimeout(() => setMessage(''), 2500);
    } catch (error) {
      console.error(error);
      setMessage(`❌ Automatische Übersetzung fehlgeschlagen: ${error.message || 'Unbekannter Fehler'}`);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="content-editor-page"><p>Laden...</p></div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="content-editor-page">
        <h1>Content-Verwaltung (DE ↔ EN)</h1>
        <p className="page-subtitle">Links Deutsch, rechts Englisch – mit direkter DeepL-Übersetzung pro Feld.</p>
        {message && <div className="save-message">{message}</div>}

        {baseSettings.map((setting) => (
          <div key={setting.key} className="content-section split-view">
            <h2><i className="fas fa-file-alt"></i>{setting.key}</h2>
            {setting.description && <p className="content-description">{setting.description}</p>}

            <div className="split-grid">
              <div className="lang-column">
                <h3>Deutsch</h3>
                <textarea
                  className="content-textarea"
                  rows={12}
                  value={drafts[setting.key]?.de ?? ''}
                  onChange={(e) => handleDraftChange(setting.key, 'de', e.target.value)}
                />
                <button className="btn-save" disabled={saving} onClick={() => handleSave(setting.key, 'de')}>
                  <i className="fas fa-save"></i> DE speichern
                </button>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button className="btn-save" disabled={saving} onClick={() => handleSaveDraft(setting.key)}>
                    <i className="fas fa-file-alt"></i> Als Draft
                  </button>
                  <button className="btn-save" disabled={saving} onClick={() => handlePublishDraft(setting.key)}>
                    <i className="fas fa-upload"></i> Publish
                  </button>
                </div>
              </div>

              <div className="translate-column">
                <button
                  className="btn-translate"
                  disabled={saving}
                  onClick={() => handleAutoTranslate(setting.key, 'de', 'en')}
                >
                  DE → EN
                </button>
                <button
                  className="btn-translate"
                  disabled={saving}
                  onClick={() => handleAutoTranslate(setting.key, 'en', 'de')}
                >
                  DE ← EN
                </button>
              </div>

              <div className="lang-column">
                <h3>English</h3>
                <textarea
                  className="content-textarea"
                  rows={12}
                  value={drafts[setting.key]?.en ?? ''}
                  onChange={(e) => handleDraftChange(setting.key, 'en', e.target.value)}
                />
                <button className="btn-save" disabled={saving} onClick={() => handleSave(setting.key, 'en')}>
                  <i className="fas fa-save"></i> EN speichern
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}

function normalizeTranslationsByLang(raw) {
  const normalized = {};
  Object.entries(raw || {}).forEach(([langCode, value]) => {
    normalized[String(langCode).toLowerCase()] = value || {};
  });
  return normalized;
}

function buildDrafts(settings, byLang) {
  const drafts = {};
  settings.forEach((setting) => {
    const deValue = formatJsonIfPossible(setting.value || '');
    const enValue = formatJsonIfPossible(byLang.en?.[setting.key] ?? setting.value ?? '');
    drafts[setting.key] = { de: deValue, en: enValue };
  });
  return drafts;
}

export default ContentEditor;
