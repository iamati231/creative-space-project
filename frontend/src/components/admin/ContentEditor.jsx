import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import './ContentEditor.css';

function ContentEditor() {
  const { token } = useAuth();
  const [baseSettings, setBaseSettings] = useState([]);
  const [translationsByLang, setTranslationsByLang] = useState({});
  const [languages, setLanguages] = useState([]);
  const [selectedLang, setSelectedLang] = useState('de');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [editingKey, setEditingKey] = useState(null);
  const [editValue, setEditValue] = useState('');

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [settingsResponse, languagesResponse, allTranslationsResponse] = await Promise.all([
        api.getSettingsByCategory(token, 'CONTENT'),
        api.getLanguages(),
        api.getAllTranslations(token),
      ]);

      if (settingsResponse.success && settingsResponse.data) {
        setBaseSettings(settingsResponse.data);
      }

      if (languagesResponse.success && languagesResponse.data) {
        setLanguages(languagesResponse.data.map((lang) => ({ ...lang, code: normalizeLang(lang.code) })));
      }

      if (allTranslationsResponse.success && allTranslationsResponse.data) {
        setTranslationsByLang(normalizeTranslationsByLang(allTranslationsResponse.data));
      }
    } catch (error) {
      console.error('Fehler beim Laden:', error);
      setMessage('❌ Laden fehlgeschlagen');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (setting) => {
    setEditingKey(setting.key);
    setEditValue(formatJsonIfPossible(getDisplayValue(setting)));
  };

  const handleCancel = () => {
    setEditingKey(null);
    setEditValue('');
  };

  const handleSave = async (key) => {
    setSaving(true);
    setMessage('');

    try {
      if (selectedLang === 'de') {
        await api.updateSetting(token, key, normalizeValueForStorage(editValue));
        setBaseSettings((prev) =>
          prev.map((s) => (s.key === key ? { ...s, value: normalizeValueForStorage(editValue) } : s)),
        );
      } else {
        await saveLanguageValue(key, editValue, selectedLang);
      }

      setMessage('✅ Gespeichert');
      setTimeout(() => setMessage(''), 3000);
      setEditingKey(null);
      setEditValue('');
    } catch (error) {
      console.error(error);
      setMessage('❌ Fehler beim Speichern');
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

  const handleAutoTranslate = async (key, baseValue) => {
    if (selectedLang === 'de') return;

    try {
      setSaving(true);
      setMessage('🔄 Übersetzung läuft...');

      const baseNormalized = normalizeValueForStorage(baseValue);
      const parsed = tryParseJson(baseNormalized);

      if (parsed && typeof parsed === 'object') {
        const translated = JSON.parse(JSON.stringify(parsed));
        const leaves = collectStringLeaves(parsed);

        for (const leaf of leaves) {
          const leafKey = `${key}.${leaf.path}`;

          await api.saveTranslation(token, {
            key: leafKey,
            langCode: 'de',
            value: leaf.value,
            category: 'CONTENT',
          });

          const response = await api.autoTranslate(token, {
            key: leafKey,
            sourceLang: 'de',
            targetLang: selectedLang,
            category: 'CONTENT',
          });

          const translatedValue = response?.data?.value;
          if (typeof translatedValue === 'string') {
            setLeafValue(translated, leaf.path, translatedValue);
          }
        }

        const translatedJson = JSON.stringify(translated, null, 2);
        await saveLanguageValue(key, translatedJson, selectedLang);

        if (editingKey === key) {
          setEditValue(translatedJson);
        }
      } else {
        await api.saveTranslation(token, {
          key,
          langCode: 'de',
          value: baseNormalized,
          category: 'CONTENT',
        });

        const response = await api.autoTranslate(token, {
          key,
          sourceLang: 'de',
          targetLang: selectedLang,
          category: 'CONTENT',
        });

        const translatedValue = response?.data?.value || '';
        await saveLanguageValue(key, translatedValue, selectedLang);

        if (editingKey === key) {
          setEditValue(translatedValue);
        }
      }

      setMessage('✅ Automatisch übersetzt mit DeepL');
      setTimeout(() => setMessage(''), 3000);
    } catch (error) {
      console.error('Auto-Translate Error:', error);
      setMessage('❌ DeepL Übersetzung fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  const groupBySection = (settings) => {
    const groups = {};
    settings.forEach((setting) => {
      const parts = setting.key.split('.');
      const section = parts[1] || 'misc';
      if (!groups[section]) {
        groups[section] = [];
      }
      groups[section].push(setting);
    });
    return groups;
  };

  const getDisplayValue = (setting) => {
    if (selectedLang === 'de') {
      return setting.value;
    }

    const translated = translationsByLang[selectedLang]?.[setting.key];
    return translated ?? setting.value;
  };

  const renderValue = (setting) => {
    const value = getDisplayValue(setting);
    const pretty = formatJsonIfPossible(value);

    if (pretty !== value) {
      return <pre className="json-preview">{pretty}</pre>;
    }

    return value;
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="content-editor-page">
          <p>Laden...</p>
        </div>
      </AdminLayout>
    );
  }

  const grouped = groupBySection(baseSettings);

  return (
    <AdminLayout>
      <div className="content-editor-page">
        <h1>Content-Verwaltung</h1>
        <p className="page-subtitle">
          Bearbeiten Sie Inhalte pro Sprache und nutzen Sie DeepL für automatische Übersetzungen.
        </p>

        {message && <div className="save-message">{message}</div>}

        <div className="language-tabs content-language-tabs">
          {languages.map((lang) => (
            <button
              key={lang.code}
              onClick={() => {
                setSelectedLang(lang.code);
                setEditingKey(null);
                setEditValue('');
              }}
              className={selectedLang === lang.code ? 'tab active' : 'tab'}
              data-testid={`content-lang-tab-${lang.code}`}
            >
              <span className="flag">{lang.flagEmoji}</span>
              <span>{lang.nativeName}</span>
            </button>
          ))}
        </div>

        {Object.entries(grouped).map(([section, items]) => (
          <div key={section} className="content-section">
            <h2>
              <i className="fas fa-layer-group"></i>
              {section.charAt(0).toUpperCase() + section.slice(1)}
            </h2>

            <div className="content-items">
              {items.map((setting) => (
                <div key={setting.key} className="content-item">
                  <div className="content-item-header">
                    <div>
                      <strong>{setting.key.split('.').pop()}</strong>
                      {setting.description && <p className="content-description">{setting.description}</p>}
                      {selectedLang !== 'de' && (
                        <p className="content-description">
                          Basiswert (DE) wird verwendet, falls keine Übersetzung für {selectedLang.toUpperCase()} existiert.
                        </p>
                      )}
                    </div>

                    <div className="content-item-actions">
                      {selectedLang !== 'de' && (
                        <button
                          onClick={() => handleAutoTranslate(setting.key, setting.value)}
                          className="btn-translate"
                          disabled={saving}
                          data-testid={`translate-content-${setting.key}`}
                        >
                          <i className="fas fa-language"></i> DeepL
                        </button>
                      )}
                      {editingKey !== setting.key && (
                        <button
                          onClick={() => handleEdit(setting)}
                          className="btn-edit"
                          data-testid={`edit-${setting.key}`}
                        >
                          <i className="fas fa-edit"></i> Bearbeiten
                        </button>
                      )}
                    </div>
                  </div>

                  {editingKey === setting.key ? (
                    <div className="content-editor">
                      <textarea
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        rows={12}
                        className="content-textarea"
                        data-testid={`textarea-${setting.key}`}
                      />
                      <div className="editor-actions">
                        <button
                          onClick={() => handleSave(setting.key)}
                          className="btn-save"
                          disabled={saving}
                          data-testid={`save-${setting.key}`}
                        >
                          <i className="fas fa-check"></i> Speichern
                        </button>
                        <button onClick={handleCancel} className="btn-cancel" disabled={saving}>
                          <i className="fas fa-times"></i> Abbrechen
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="content-value">{renderValue(setting)}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}

function tryParseJson(value) {
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function formatJsonIfPossible(value) {
  const parsed = tryParseJson(value);
  if (parsed && typeof parsed === 'object') {
    return JSON.stringify(parsed, null, 2);
  }
  return value;
}

function normalizeValueForStorage(value) {
  const parsed = tryParseJson(value);
  if (parsed && typeof parsed === 'object') {
    return JSON.stringify(parsed);
  }
  return value;
}

function collectStringLeaves(node, path = '') {
  const leaves = [];

  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      const nextPath = path ? `${path}.${index}` : `${index}`;
      leaves.push(...collectStringLeaves(item, nextPath));
    });
    return leaves;
  }

  if (typeof node === 'object' && node !== null) {
    Object.keys(node).forEach((key) => {
      const value = node[key];
      const nextPath = path ? `${path}.${key}` : key;

      if (typeof value === 'string') {
        leaves.push({ path: nextPath, value });
      } else {
        leaves.push(...collectStringLeaves(value, nextPath));
      }
    });
  }

  return leaves;
}

function setLeafValue(node, path, value) {
  const parts = path.split('.');
  let current = node;

  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    const index = Number(part);
    const key = Number.isInteger(index) && Array.isArray(current) ? index : part;
    current = current[key];
    if (current == null) return;
  }

  const last = parts[parts.length - 1];
  const lastIndex = Number(last);
  const lastKey = Number.isInteger(lastIndex) && Array.isArray(current) ? lastIndex : last;
  current[lastKey] = value;
}

function normalizeLang(code = 'de') {
  return String(code).toLowerCase();
}

function normalizeTranslationsByLang(raw) {
  const normalized = {};
  Object.entries(raw || {}).forEach(([langCode, values]) => {
    normalized[normalizeLang(langCode)] = values || {};
  });
  return normalized;
}

export default ContentEditor;
