import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { safeMediaSrc } from '../../utils/safeUrl';
import './MediaPickerModal.css';

interface Asset {
  filename: string;
  size: number;
  modifiedAt: number;
  url: string;
}

interface MediaPickerModalProps {
  /** Modal öffnen/schließen */
  open: boolean;
  onClose: () => void;
  /** Wird mit der relativen Asset-URL aufgerufen, z.B. /api/public/assets/xyz.png */
  onSelect: (url: string) => void;
  /** Optionaler Titel für den Modal-Header */
  title?: string;
  /** Callback zum Auflösen relativer Asset-URLs für die Vorschau */
  resolveAssetUrl?: (url: string) => string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

const MediaPickerModal: React.FC<MediaPickerModalProps> = ({
  open,
  onClose,
  onSelect,
  title = 'Aus Media Library auswählen',
  resolveAssetUrl,
}) => {
  const { token } = useAuth() as any;
  const [assets, setAssets]   = useState<Asset[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch]   = useState('');
  const [hovered, setHovered] = useState<string | null>(null);

  const resolve = resolveAssetUrl ?? ((url: string) => url);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAssets(token);
      setAssets(res?.data || []);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (open) { load(); setSearch(''); }
  }, [open, load]);

  // ESC schließt das Modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    if (open) document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const filtered = assets.filter(a =>
    a.filename.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="mpm-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="mpm-modal" onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="mpm-header">
          <div className="mpm-title">
            <i className="fas fa-photo-video"></i>
            <span>{title}</span>
          </div>
          <button className="mpm-close" onClick={onClose} aria-label="Schließen">
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Suche */}
        <div className="mpm-search-bar">
          <i className="fas fa-search"></i>
          <input
            type="text"
            placeholder="Dateiname suchen…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoFocus
          />
          {search && (
            <button className="mpm-clear" onClick={() => setSearch('')}>
              <i className="fas fa-times"></i>
            </button>
          )}
          <span className="mpm-count">{filtered.length} Datei{filtered.length !== 1 ? 'en' : ''}</span>
        </div>

        {/* Grid */}
        <div className="mpm-body">
          {loading ? (
            <div className="mpm-state">
              <div className="mpm-spinner"></div>
              <p>Lade Dateien…</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="mpm-state">
              <i className="fas fa-images"></i>
              <p>{search ? 'Keine Treffer.' : 'Noch keine Dateien vorhanden.'}</p>
            </div>
          ) : (
            <div className="mpm-grid">
              {filtered.map(asset => (
                <button
                  key={asset.filename}
                  className={`mpm-card${hovered === asset.filename ? ' mpm-card--hover' : ''}`}
                  onClick={() => { onSelect(asset.url); onClose(); }}
                  onMouseEnter={() => setHovered(asset.filename)}
                  onMouseLeave={() => setHovered(null)}
                  title={`${asset.filename} · ${formatBytes(asset.size)}`}
                >
                  <div className="mpm-card-img">
                    <img src={safeMediaSrc(resolve(asset.url))} alt={asset.filename} loading="lazy" />
                    <div className="mpm-card-overlay">
                      <i className="fas fa-check-circle"></i>
                      <span>Auswählen</span>
                    </div>
                  </div>
                  <p className="mpm-card-name">{asset.filename}</p>
                  <p className="mpm-card-size">{formatBytes(asset.size)}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mpm-footer">
          <span className="mpm-hint">
            <i className="fas fa-info-circle"></i>
            Klicke auf ein Bild, um es auszuwählen
          </span>
          <button className="mpm-cancel" onClick={onClose}>Abbrechen</button>
        </div>
      </div>
    </div>
  );
};

export default MediaPickerModal;
