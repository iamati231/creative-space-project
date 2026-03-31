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
        setLanguages(languagesResponse.data);
      }

      if (allTranslationsResponse.success && allTranslationsResponse.data) {
        setTranslationsByLang(allTranslationsResponse.data);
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
    setEditValue(getDisplayValue(setting));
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
        await api.updateSetting(token, key, editValue);
        setBaseSettings((prev) => prev.map((s) => (s.key === key ? { ...s, value: editValue } : s)));
      } else {
        await api.saveTranslation(token, {
          key,
          langCode: selectedLang,
          value: editValue,
          category: 'CONTENT',
        });

        setTranslationsByLang((prev) => ({
          ...prev,
          [selectedLang]: {
            ...prev[selectedLang],
            [key]: editValue,
          },
        }));
      }

      setMessage('✅ Gespeichert');
      setTimeout(() => setMessage(''), 3000);
      setEditingKey(null);
      setEditValue('');
    } catch (error) {
      setMessage('❌ Fehler beim Speichern');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoTranslate = async (key, baseValue) => {
    if (selectedLang === 'de') return;

    try {
      setSaving(true);
      setMessage('🔄 Übersetzung läuft...');

      // Ensure source text exists in translations table for DeepL endpoint
      await api.saveTranslation(token, {
        key,
        langCode: 'de',
        value: baseValue,
        category: 'CONTENT',
      });

      const response = await api.autoTranslate(token, {
        key,
        sourceLang: 'de',
        targetLang: selectedLang,
        category: 'CONTENT',
      });

      if (!response.success || !response.data) {
        throw new Error('Auto-translate response invalid');
      }

      const translatedValue = response.data.value || '';

      setTranslationsByLang((prev) => ({
        ...prev,
        [selectedLang]: {
          ...prev[selectedLang],
          [key]: translatedValue,
        },
      }));

      if (editingKey === key) {
        setEditValue(translatedValue);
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

    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed) || typeof parsed === 'object') {
        return <pre className="json-preview">{JSON.stringify(parsed, null, 2)}</pre>;
      }
      return value;
    } catch {
      return value;
    }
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
        <p className="page-subtitle">Bearbeiten Sie Inhalte pro Sprache und nutzen Sie DeepL für automatische Übersetzungen.</p>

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
                        rows={10}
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

export default ContentEditor;
