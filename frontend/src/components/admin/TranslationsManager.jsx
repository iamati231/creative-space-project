import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import './TranslationsManager.css';

function TranslationsManager() {
  const { token } = useAuth();
  const { i18n } = useTranslation();
  const [translations, setTranslations] = useState({});
  const [languages, setLanguages] = useState([]);
  const [selectedLang, setSelectedLang] = useState('de');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [editingKey, setEditingKey] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  useEffect(() => {
    loadLanguages();
    loadTranslations();
  }, []);

  const loadLanguages = async () => {
    try {
      const response = await api.getLanguages();
      if (response.success && response.data) {
        setLanguages(response.data);
      }
    } catch (error) {
      console.error('Fehler beim Laden der Sprachen:', error);
    }
  };

  const loadTranslations = async () => {
    setLoading(true);
    try {
      const response = await api.getAllTranslations(token);
      if (response.success && response.data) {
        setTranslations(response.data);
      }
    } catch (error) {
      console.error('Fehler beim Laden der Übersetzungen:', error);
      setMessage('❌ Fehler beim Laden');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (key) => {
    try {
      await api.saveTranslation(token, {
        key: key,
        langCode: selectedLang,
        value: editValue,
        category: 'UI'
      });
      
      setMessage('✅ Gespeichert');
      setTimeout(() => setMessage(''), 3000);
      
      // Update local state
      setTranslations(prev => ({
        ...prev,
        [selectedLang]: {
          ...prev[selectedLang],
          [key]: editValue
        }
      }));
      
      setEditingKey(null);
      setEditValue('');
    } catch (error) {
      setMessage('❌ Fehler beim Speichern');
    }
  };

  const handleAdd = async () => {
    if (!newKey || !newValue) {
      setMessage('⚠️ Bitte Schlüssel und Wert eingeben');
      return;
    }

    try {
      await api.saveTranslation(token, {
        key: newKey,
        langCode: selectedLang,
        value: newValue,
        category: 'UI'
      });
      
      setMessage('✅ Übersetzung hinzugefügt');
      setTimeout(() => setMessage(''), 3000);
      
      // Update local state
      setTranslations(prev => ({
        ...prev,
        [selectedLang]: {
          ...prev[selectedLang],
          [newKey]: newValue
        }
      }));
      
      setNewKey('');
      setNewValue('');
      setShowAddForm(false);
    } catch (error) {
      setMessage('❌ Fehler beim Hinzufügen');
    }
  };

  const handleDelete = async (key) => {
    if (!window.confirm(`Übersetzung "${key}" für ${selectedLang} löschen?`)) {
      return;
    }

    try {
      await api.deleteTranslation(token, key, selectedLang);
      
      setMessage('✅ Gelöscht');
      setTimeout(() => setMessage(''), 3000);
      
      // Update local state
      setTranslations(prev => {
        const updated = { ...prev };
        if (updated[selectedLang]) {
          delete updated[selectedLang][key];
        }
        return updated;
      });
    } catch (error) {
      setMessage('❌ Fehler beim Löschen');
    }
  };

  const handleAutoTranslate = async (key, currentLang) => {
    // Determine source and target language
    const sourceLang = currentLang === 'de' ? 'de' : 'en';
    const targetLang = currentLang === 'de' ? 'en' : 'de';
    
    if (!translations[sourceLang] || !translations[sourceLang][key]) {
      setMessage(`⚠️ Quellübersetzung nicht gefunden für ${sourceLang.toUpperCase()}`);
      return;
    }

    try {
      setMessage('🔄 Übersetzung läuft...');
      
      const response = await api.autoTranslate(token, {
        key: key,
        sourceLang: sourceLang,
        targetLang: targetLang,
        category: 'UI'
      });
      
      if (response.success) {
        setMessage('✅ Automatisch übersetzt mit DeepL');
        setTimeout(() => setMessage(''), 3000);
        
        // Update local state
        setTranslations(prev => ({
          ...prev,
          [targetLang]: {
            ...prev[targetLang],
            [key]: response.data.value
          }
        }));
      } else {
        setMessage('❌ Übersetzung fehlgeschlagen');
      }
    } catch (error) {
      console.error('Auto-Translate Error:', error);
      setMessage('❌ Fehler bei automatischer Übersetzung');
    }
  };

  const currentTranslations = translations[selectedLang] || {};
  const translationKeys = Object.keys(currentTranslations).sort();

  return (
    <AdminLayout>
      <div className="translations-manager-page">
        <div className="page-header">
          <div>
            <h1>Übersetzungen</h1>
            <p className="page-subtitle">Mehrsprachige Inhalte verwalten</p>
          </div>
          <button 
            onClick={() => setShowAddForm(!showAddForm)}
            className="btn-add"
            data-testid="add-translation-btn"
          >
            <i className="fas fa-plus"></i> Neue Übersetzung
          </button>
        </div>

        {message && <div className="save-message">{message}</div>}

        {/* Language Tabs */}
        <div className="language-tabs">
          {languages.map(lang => (
            <button
              key={lang.code}
              onClick={() => setSelectedLang(lang.code)}
              className={selectedLang === lang.code ? 'tab active' : 'tab'}
              data-testid={`lang-tab-${lang.code}`}
            >
              <span className="flag">{lang.flagEmoji}</span>
              <span>{lang.nativeName}</span>
              <span className="count">({Object.keys(translations[lang.code] || {}).length})</span>
            </button>
          ))}
        </div>

        {/* Add Form */}
        {showAddForm && (
          <div className="add-form">
            <h3>Neue Übersetzung für {selectedLang.toUpperCase()}</h3>
            <div className="form-row">
              <input
                type="text"
                placeholder="Schlüssel (z.B. nav.home)"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                className="input-key"
                data-testid="new-key-input"
              />
              <input
                type="text"
                placeholder="Übersetzung"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                className="input-value"
                data-testid="new-value-input"
              />
              <button onClick={handleAdd} className="btn-save" data-testid="save-new-btn">
                <i className="fas fa-check"></i> Hinzufügen
              </button>
              <button onClick={() => setShowAddForm(false)} className="btn-cancel">
                <i className="fas fa-times"></i>
              </button>
            </div>
          </div>
        )}

        {/* Translations List */}
        <div className="translations-content">
          {loading ? (
            <p>Laden...</p>
          ) : (
            <div className="translations-list">
              {translationKeys.length === 0 ? (
                <p className="no-translations">Keine Übersetzungen vorhanden für {selectedLang.toUpperCase()}</p>
              ) : (
                translationKeys.map(key => (
                  <div key={key} className="translation-item">
                    <div className="translation-key">
                      <code>{key}</code>
                    </div>
                    
                    {editingKey === key ? (
                      <div className="translation-edit">
                        <input
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="edit-input"
                          autoFocus
                          data-testid={`edit-input-${key}`}
                        />
                        <button 
                          onClick={() => handleSave(key)} 
                          className="btn-save-small"
                          data-testid={`save-btn-${key}`}
                        >
                          <i className="fas fa-check"></i>
                        </button>
                        <button 
                          onClick={() => setEditingKey(null)} 
                          className="btn-cancel-small"
                        >
                          <i className="fas fa-times"></i>
                        </button>
                      </div>
                    ) : (
                      <div className="translation-value">
                        <span>{currentTranslations[key]}</span>
                        <div className="translation-actions">
                          <button
                            onClick={() => handleAutoTranslate(key, selectedLang)}
                            className="btn-translate-small"
                            title={`Automatisch übersetzen: ${selectedLang === 'de' ? 'DE → EN' : 'EN → DE'}`}
                            data-testid={`translate-btn-${key}`}
                          >
                            <i className="fas fa-language"></i>
                          </button>
                          <button
                            onClick={() => {
                              setEditingKey(key);
                              setEditValue(currentTranslations[key]);
                            }}
                            className="btn-edit-small"
                            data-testid={`edit-btn-${key}`}
                          >
                            <i className="fas fa-edit"></i>
                          </button>
                          <button
                            onClick={() => handleDelete(key)}
                            className="btn-delete-small"
                            data-testid={`delete-btn-${key}`}
                          >
                            <i className="fas fa-trash"></i>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Statistics */}
        <div className="translations-stats">
          <div className="stat-card">
            <i className="fas fa-language"></i>
            <div>
              <strong>{languages.length}</strong>
              <span>Sprachen</span>
            </div>
          </div>
          <div className="stat-card">
            <i className="fas fa-key"></i>
            <div>
              <strong>{translationKeys.length}</strong>
              <span>Übersetzungen ({selectedLang.toUpperCase()})</span>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default TranslationsManager;
