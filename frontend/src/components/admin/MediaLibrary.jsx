import React, { useEffect, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

function MediaLibrary() {
  const { token } = useAuth();
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadAssets();
  }, []);

  const loadAssets = async () => {
    setLoading(true);
    try {
      const res = await api.listAssets(token);
      setAssets(res?.data || []);
    } catch (e) {
      setMessage('❌ Medien konnten nicht geladen werden');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (filename) => {
    if (!window.confirm(`${filename} wirklich löschen?`)) return;
    try {
      await api.deleteAsset(token, filename);
      setAssets(prev => prev.filter(a => a.filename !== filename));
      setMessage('✅ Datei gelöscht');
      setTimeout(() => setMessage(''), 2000);
    } catch {
      setMessage('❌ Löschen fehlgeschlagen');
    }
  };

  return (
    <AdminLayout>
      <div className="settings-editor-page">
        <h1>Media Library</h1>
        <p className="page-subtitle">Zentrale Medienverwaltung für hochgeladene Dateien</p>
        {message && <div className="save-message">{message}</div>}

        {loading ? <p>Laden...</p> : (
          <div className="settings-list">
            {assets.map(a => (
              <div key={a.filename} className="setting-item">
                <div className="setting-info">
                  <label className="setting-label">{a.filename}</label>
                  <p className="setting-description">
                    {(a.size / 1024).toFixed(1)} KB • {new Date(a.modifiedAt).toLocaleString('de-DE')}
                  </p>
                </div>
                <div className="setting-control">
                  <a className="btn-save-small" href={a.url} target="_blank" rel="noreferrer">
                    <i className="fas fa-eye"></i>
                  </a>
                  <button className="btn-save-small" onClick={() => handleDelete(a.filename)}>
                    <i className="fas fa-trash"></i>
                  </button>
                </div>
              </div>
            ))}
            {assets.length === 0 && <p>Keine Medien vorhanden.</p>}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

export default MediaLibrary;
