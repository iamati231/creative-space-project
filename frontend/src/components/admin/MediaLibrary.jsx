import React, { useEffect, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

function MediaLibrary() {
  const { token } = useAuth();
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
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

  const handleUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      await api.uploadAsset(token, file);
      await loadAssets();
      setMessage('✅ Datei hochgeladen');
      setTimeout(() => setMessage(''), 2000);
    } catch (e) {
      setMessage('❌ Upload fehlgeschlagen');
    } finally {
      setUploading(false);
    }
  };

  const copyUrl = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('🔗 URL kopiert');
      setTimeout(() => setMessage(''), 1600);
    } catch {
      setMessage('❌ URL konnte nicht kopiert werden');
    }
  };

  const isImage = (filename = '') => /\.(png|jpe?g|gif|svg|webp|ico)$/i.test(filename);

  return (
    <AdminLayout>
      <div className="settings-editor-page">
        <h1>Media Library</h1>
        <p className="page-subtitle">Zentrale Medienverwaltung für hochgeladene Dateien</p>
        {message && <div className="save-message">{message}</div>}

        <div className="upload-area" style={{ marginBottom: '1rem' }}>
          <input
            type="file"
            id="media-upload-input"
            onChange={(e) => handleUpload(e.target.files?.[0])}
            style={{ display: 'none' }}
            disabled={uploading}
          />
          <label htmlFor="media-upload-input" className="btn-save" style={{ display: 'inline-flex', cursor: uploading ? 'not-allowed' : 'pointer' }}>
            <i className="fas fa-upload"></i> {uploading ? 'Lädt hoch...' : 'Asset hochladen'}
          </label>
          <button className="btn-save" onClick={loadAssets} disabled={loading || uploading}>
            <i className="fas fa-sync-alt"></i> Aktualisieren
          </button>
        </div>

        {loading ? <p>Laden...</p> : (
          <div className="settings-list">
            {assets.map(a => (
              <div key={a.filename} className="setting-item">
                <div className="setting-info">
                  <label className="setting-label">{a.filename}</label>
                  <p className="setting-description">
                    {(a.size / 1024).toFixed(1)} KB • {new Date(a.modifiedAt).toLocaleString('de-DE')}
                  </p>
                  {isImage(a.filename) && (
                    <div style={{ marginTop: '0.5rem' }}>
                      <img src={a.url} alt={a.filename} style={{ maxHeight: 48, borderRadius: 6, border: '1px solid #e2e8f0' }} />
                    </div>
                  )}
                </div>
                <div className="setting-control">
                  <button className="btn-save-small" onClick={() => copyUrl(a.url)} title="URL kopieren">
                    <i className="fas fa-link"></i>
                  </button>
                  <a className="btn-save-small" href={a.url} target="_blank" rel="noreferrer" title="Öffnen">
                    <i className="fas fa-eye"></i>
                  </a>
                  <button className="btn-save-small" onClick={() => handleDelete(a.filename)} title="Löschen">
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
