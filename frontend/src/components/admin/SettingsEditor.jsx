import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import './SettingsEditor.css';

function SettingsEditor() {
  const { token } = useAuth();
  const [activeCategory, setActiveCategory] = useState('SYSTEM');
  const [settings, setSettings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const categories = [
    { key: 'SYSTEM', label: 'System', icon: 'fa-cog' },
    { key: 'MAIL', label: 'E-Mail', icon: 'fa-envelope' },
    { key: 'CONTACT', label: 'Kontakt', icon: 'fa-address-book' },
    { key: 'FEATURE', label: 'Features', icon: 'fa-toggle-on' },
  ];

  useEffect(() => {
    loadSettings(activeCategory);
  }, [activeCategory]);

  const loadSettings = async (category) => {
    setLoading(true);
    try {
      const response = await api.getSettingsByCategory(token, category);
      if (response.success && response.data) {
        setSettings(response.data);
      }
    } catch (error) {
      console.error('Fehler beim Laden:', error);
      setMessage('❌ Laden fehlgeschlagen');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (key, value) => {
    setSettings(prev => prev.map(s => 
      s.key === key ? { ...s, value } : s
    ));
  };

  const handleSave = async (key) => {
    setSaving(true);
    setMessage('');

    const setting = settings.find(s => s.key === key);
    if (!setting) return;

    try {
      await api.updateSetting(token, key, setting.value);
      setMessage('✅ Gespeichert');
      setTimeout(() => setMessage(''), 3000);
    } catch (error) {
      setMessage('❌ Fehler beim Speichern');
    } finally {
      setSaving(false);
    }
  };

  const renderInput = (setting) => {
    // Boolean (true/false)
    if (setting.value === 'true' || setting.value === 'false') {
      return (
        <select
          value={setting.value}
          onChange={(e) => handleChange(setting.key, e.target.value)}
          className="setting-select"
          data-testid={`input-${setting.key}`}
        >
          <option value="true">Aktiviert</option>
          <option value="false">Deaktiviert</option>
        </select>
      );
    }

    // Textarea für längere Werte
    if (setting.value && setting.value.length > 100) {
      return (
        <textarea
          value={setting.value}
          onChange={(e) => handleChange(setting.key, e.target.value)}
          rows={4}
          className="setting-textarea"
          data-testid={`input-${setting.key}`}
        />
      );
    }

    // Standard Text Input
    return (
      <input
        type="text"
        value={setting.value || ''}
        onChange={(e) => handleChange(setting.key, e.target.value)}
        className="setting-input"
        placeholder={setting.description}
        data-testid={`input-${setting.key}`}
      />
    );
  };

  return (
    <AdminLayout>
      <div className="settings-editor-page">
        <h1>Einstellungen</h1>
        <p className="page-subtitle">System-, Mail- und Feature-Einstellungen verwalten</p>

        {message && <div className="save-message">{message}</div>}

        <div className="settings-tabs">
          {categories.map(cat => (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={activeCategory === cat.key ? 'tab active' : 'tab'}
              data-testid={`tab-${cat.key}`}
            >
              <i className={`fas ${cat.icon}`}></i>
              {cat.label}
            </button>
          ))}
        </div>

        <div className="settings-content">
          {loading ? (
            <p>Laden...</p>
          ) : (
            <div className="settings-list">
              {settings.map(setting => (
                <div key={setting.key} className="setting-item">
                  <div className="setting-info">
                    <label className="setting-label">
                      {setting.key}
                    </label>
                    {setting.description && (
                      <p className="setting-description">{setting.description}</p>
                    )}
                  </div>

                  <div className="setting-control">
                    {renderInput(setting)}
                    <button
                      onClick={() => handleSave(setting.key)}
                      className="btn-save-small"
                      disabled={saving}
                      data-testid={`save-${setting.key}`}
                    >
                      <i className="fas fa-check"></i>
                    </button>
                  </div>
                </div>
              ))}

              {settings.length === 0 && (
                <p className="no-settings">Keine Einstellungen in dieser Kategorie.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

export default SettingsEditor;
