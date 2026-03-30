import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import './ContentEditor.css';

function ContentEditor() {
  const { token } = useAuth();
  const [settings, setSettings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [editingKey, setEditingKey] = useState(null);
  const [editValue, setEditValue] = useState('');

  useEffect(() => {
    loadContent();
  }, []);

  const loadContent = async () => {
    try {
      const response = await api.getSettingsByCategory(token, 'CONTENT');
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

  const handleEdit = (setting) => {
    setEditingKey(setting.key);
    setEditValue(setting.value);
  };

  const handleCancel = () => {
    setEditingKey(null);
    setEditValue('');
  };

  const handleSave = async (key) => {
    setSaving(true);
    setMessage('');

    try {
      await api.updateSetting(token, key, editValue);
      setMessage('✅ Gespeichert');
      setTimeout(() => setMessage(''), 3000);
      
      // Aktualisiere lokalen State
      setSettings(prev => prev.map(s => 
        s.key === key ? { ...s, value: editValue } : s
      ));
      
      setEditingKey(null);
      setEditValue('');
    } catch (error) {
      setMessage('❌ Fehler beim Speichern');
    } finally {
      setSaving(false);
    }
  };

  const groupBySection = (settings) => {
    const groups = {};
    settings.forEach(setting => {
      const parts = setting.key.split('.');
      const section = parts[1]; // z.B. "header", "hero", "about"
      if (!groups[section]) {
        groups[section] = [];
      }
      groups[section].push(setting);
    });
    return groups;
  };

  const renderValue = (setting) => {
    // Versuche JSON zu parsen für schönere Darstellung
    try {
      const parsed = JSON.parse(setting.value);
      if (Array.isArray(parsed)) {
        return <pre className="json-preview">{JSON.stringify(parsed, null, 2)}</pre>;
      }
      if (typeof parsed === 'object') {
        return <pre className="json-preview">{JSON.stringify(parsed, null, 2)}</pre>;
      }
      return setting.value;
    } catch {
      return setting.value;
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

  const grouped = groupBySection(settings);

  return (
    <AdminLayout>
      <div className="content-editor-page">
        <h1>Content-Verwaltung</h1>
        <p className="page-subtitle">Bearbeiten Sie Inhalte Ihrer Website</p>

        {message && <div className="save-message">{message}</div>}

        {Object.entries(grouped).map(([section, items]) => (
          <div key={section} className="content-section">
            <h2>
              <i className="fas fa-layer-group"></i> 
              {section.charAt(0).toUpperCase() + section.slice(1)}
            </h2>

            <div className="content-items">
              {items.map(setting => (
                <div key={setting.key} className="content-item">
                  <div className="content-item-header">
                    <div>
                      <strong>{setting.key.split('.').pop()}</strong>
                      {setting.description && (
                        <p className="content-description">{setting.description}</p>
                      )}
                    </div>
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
                        <button 
                          onClick={handleCancel} 
                          className="btn-cancel"
                          disabled={saving}
                        >
                          <i className="fas fa-times"></i> Abbrechen
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="content-value">
                      {renderValue(setting)}
                    </div>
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
