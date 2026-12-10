import React, { useCallback, useEffect, useRef, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { safeHref, safeMediaSrc } from '../../utils/safeUrl';
import './MediaLibrary.css';

interface Asset {
  filename: string;
  size: number;
  modifiedAt: number;
  url: string;
}

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml', 'image/webp', 'image/x-icon'];
const MAX_FILE_SIZE_MB = 10;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getExt(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.substring(dot + 1).toUpperCase() : '?';
}

const MediaLibrary: React.FC = () => {
  const { token } = useAuth() as any;

  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.listAssets(token);
      setAssets(res?.data || []);
    } catch {
      showMsg('Dateien konnten nicht geladen werden.', false);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  function showMsg(text: string, ok: boolean) {
    setMessage({ text, ok });
    setTimeout(() => setMessage(null), 3500);
  }

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const errors: string[] = [];
    const valid: File[] = [];

    Array.from(files).forEach(file => {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        errors.push(`${file.name}: nicht unterstütztes Format`);
      } else if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
        errors.push(`${file.name}: zu groß (max. ${MAX_FILE_SIZE_MB} MB)`);
      } else {
        valid.push(file);
      }
    });

    if (valid.length === 0) { showMsg(errors.join(' · '), false); return; }

    setUploading(true);
    const uploadErrors = [...errors];
    await Promise.all(valid.map(file =>
      api.uploadAsset(token, file, null).catch(() => {
        uploadErrors.push(`${file.name}: Upload fehlgeschlagen`);
      })
    ));
    await load();
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';

    if (uploadErrors.length > 0) {
      showMsg(`Hochgeladen. Fehler: ${uploadErrors.join(' · ')}`, false);
    } else {
      showMsg(`${valid.length} Datei${valid.length > 1 ? 'en' : ''} erfolgreich hochgeladen.`, true);
    }
  }

  async function handleDelete(filename: string) {
    try {
      await api.deleteAsset(token, filename);
      setAssets(prev => prev.filter(a => a.filename !== filename));
      showMsg('Datei gelöscht.', true);
    } catch {
      showMsg('Löschen fehlgeschlagen.', false);
    } finally {
      setConfirmDelete(null);
    }
  }

  function copyUrl(url: string) {
    navigator.clipboard.writeText(`${window.location.origin}${url}`)
      .then(() => { setCopiedUrl(url); setTimeout(() => setCopiedUrl(null), 2000); })
      .catch(() => showMsg('URL konnte nicht kopiert werden.', false));
  }

  const onDragOver  = (e: React.DragEvent) => { e.preventDefault(); setDragging(true); };
  const onDragLeave = () => setDragging(false);
  const onDrop = (e: React.DragEvent) => { e.preventDefault(); setDragging(false); handleUpload(e.dataTransfer.files); };

  const filtered = assets.filter(a => a.filename.toLowerCase().includes(search.toLowerCase()));
  const totalSize = assets.reduce((s, a) => s + a.size, 0);

  return (
    <AdminLayout>
      <div className="ml-page">

        {/* ── Header ─────────────────────────────────────────────── */}
        <div className="ml-header">
          <div>
            <h1>Media Library</h1>
            <p className="ml-subtitle">
              {assets.length} Datei{assets.length !== 1 ? 'en' : ''} &middot; {formatBytes(totalSize)} gesamt
            </p>
          </div>
          <button className="btn-add" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            <i className={uploading ? 'fas fa-spinner fa-spin' : 'fas fa-upload'}></i>
            {uploading ? 'Lädt hoch…' : 'Hochladen'}
          </button>
        </div>

        {message && (
          <div className={message.ok ? 'alert-success' : 'alert-error'}>
            <i className={`fas ${message.ok ? 'fa-check-circle' : 'fa-exclamation-circle'}`}></i>
            {message.text}
          </div>
        )}

        {/* ── Drop-Zone ──────────────────────────────────────────── */}
        <div
          className={`ml-dropzone${dragging ? ' ml-dropzone--active' : ''}${uploading ? ' ml-dropzone--uploading' : ''}`}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onClick={() => !uploading && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={e => e.key === 'Enter' && fileInputRef.current?.click()}
          aria-label="Datei-Upload-Zone"
        >
          <i className={`fas ${uploading ? 'fa-spinner fa-spin' : dragging ? 'fa-cloud-download-alt' : 'fa-cloud-upload-alt'}`}></i>
          <span>{uploading ? 'Wird hochgeladen…' : 'Hierher ziehen oder klicken zum Auswählen'}</span>
          <small>PNG, JPG, GIF, SVG, WEBP, ICO &middot; max. {MAX_FILE_SIZE_MB} MB pro Datei</small>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          multiple
          style={{ display: 'none' }}
          onChange={e => handleUpload(e.target.files)}
        />

        {/* ── Suchleiste ─────────────────────────────────────────── */}
        {assets.length > 0 && (
          <div className="ml-toolbar">
            <div className="ml-search">
              <i className="fas fa-search"></i>
              <input
                type="text"
                placeholder="Dateiname suchen…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button className="ml-search-clear" onClick={() => setSearch('')} aria-label="Suche leeren">
                  <i className="fas fa-times"></i>
                </button>
              )}
            </div>
            <span className="ml-count">{filtered.length} von {assets.length}</span>
          </div>
        )}

        {/* ── Grid ───────────────────────────────────────────────── */}
        {loading ? (
          <div className="ml-empty">
            <div className="ml-spinner"></div>
            <p>Lade Dateien…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="ml-empty">
            <i className="fas fa-images"></i>
            <p>{search ? 'Keine Dateien gefunden.' : 'Noch keine Dateien hochgeladen.'}</p>
            {!search && (
              <button className="btn-add" onClick={() => fileInputRef.current?.click()}>
                <i className="fas fa-upload"></i> Erste Datei hochladen
              </button>
            )}
          </div>
        ) : (
          <div className="ml-grid">
            {filtered.map(asset => (
              <div key={asset.filename} className="ml-card">

                {/* Vorschau */}
                <div className="ml-card-preview">
                  <img src={safeMediaSrc(asset.url)} alt={asset.filename} loading="lazy" />
                  <span className="ml-card-ext">{getExt(asset.filename)}</span>
                </div>

                {/* Info */}
                <div className="ml-card-body">
                  <p className="ml-card-name" title={asset.filename}>{asset.filename}</p>
                  <p className="ml-card-meta">
                    <span>{formatBytes(asset.size)}</span>
                    <span>{formatDate(asset.modifiedAt)}</span>
                  </p>
                </div>

                {/* Aktionen */}
                <div className="ml-card-actions">
                  {confirmDelete === asset.filename ? (
                    <div className="ml-confirm">
                      <span>Löschen?</span>
                      <button className="ml-btn-yes" onClick={() => handleDelete(asset.filename)}>
                        <i className="fas fa-check"></i> Ja
                      </button>
                      <button className="ml-btn-no" onClick={() => setConfirmDelete(null)}>
                        <i className="fas fa-times"></i>
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        className={`ml-btn-copy${copiedUrl === asset.url ? ' ml-btn-copy--done' : ''}`}
                        onClick={() => copyUrl(asset.url)}
                        title="URL in Zwischenablage kopieren"
                      >
                        <i className={`fas ${copiedUrl === asset.url ? 'fa-check' : 'fa-copy'}`}></i>
                        {copiedUrl === asset.url ? 'Kopiert!' : 'URL kopieren'}
                      </button>
                      <a
                        className="ml-btn-open"
                        href={safeHref(asset.url)}
                        target="_blank"
                        rel="noreferrer"
                        title="In neuem Tab öffnen"
                      >
                        <i className="fas fa-external-link-alt"></i>
                      </a>
                      <button
                        className="ml-btn-delete"
                        onClick={() => setConfirmDelete(asset.filename)}
                        title="Datei löschen"
                      >
                        <i className="fas fa-trash"></i>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default MediaLibrary;
