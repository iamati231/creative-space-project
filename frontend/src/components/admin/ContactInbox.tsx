import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { safeMailto } from '../../utils/safeUrl';
import './ContactInbox.css';

function ContactInbox() {
  const { token } = useAuth();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('all'); // all | unread | read
  const [message, setMessage] = useState('');
  const [downloadingFile, setDownloadingFile] = useState('');

  useEffect(() => {
    loadContacts();
  }, []);

  const loadContacts = async () => {
    try {
      const res = await api.getAdminContacts(token);
      setContacts(res?.data || []);
    } catch (e) {
      setMessage('Fehler beim Laden der Anfragen');
    } finally {
      setLoading(false);
    }
  };

  const handleOpen = async (contact) => {
    setSelected(contact);
    if (!contact.read) {
      try {
        await api.markContactRead(token, contact.id);
        setContacts(prev => prev.map(c => c.id === contact.id ? { ...c, read: true } : c));
      } catch (e) {}
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Anfrage wirklich löschen?')) return;
    try {
      await api.deleteContact(token, id);
      setContacts(prev => prev.filter(c => c.id !== id));
      if (selected?.id === id) setSelected(null);
      setMessage('Anfrage gelöscht');
      setTimeout(() => setMessage(''), 2500);
    } catch {
      setMessage('Fehler beim Löschen');
    }
  };

  const filtered = contacts.filter(c => {
    if (filter === 'unread') return !c.read;
    if (filter === 'read') return c.read;
    return true;
  });

  const unreadCount = contacts.filter(c => !c.read).length;

  const formatDate = (str) => {
    if (!str) return '';
    try {
      return new Date(str).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    } catch { return str; }
  };

  const parseAttachments = (raw) => {
    if (!raw) return [];
    const trimmed = String(raw).trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map(v => String(v).trim()).filter(Boolean);
      } catch {}
    }
    return trimmed.split(',').map(v => v.trim()).filter(Boolean);
  };

  const originalFilename = (stored) => stored.split('_').slice(1).join('_') || stored;

  const handleAttachmentDownload = async (storedFilename) => {
    if (!selected?.id) return;
    setDownloadingFile(storedFilename);
    try {
      const { blob, filename } = await api.downloadContactAttachment(token, selected.id, storedFilename);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = originalFilename(filename);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setMessage('Download gestartet');
      setTimeout(() => setMessage(''), 2200);
    } catch (e) {
      setMessage(e.message || 'Download fehlgeschlagen');
    } finally {
      setDownloadingFile('');
    }
  };

  return (
    <AdminLayout>
      <div className="inbox-page">
        <div className="inbox-header">
          <div>
            <h1>Kontakt-Posteingang</h1>
            <p className="page-subtitle">Alle Kontaktanfragen im Überblick</p>
          </div>
          <div className="inbox-stats">
            {unreadCount > 0 && (
              <span className="inbox-badge" data-testid="unread-count">{unreadCount} ungelesen</span>
            )}
          </div>
        </div>

        {message && <div className="inbox-message" data-testid="inbox-message">{message}</div>}

        <div className="inbox-layout">
          {/* List panel */}
          <div className="inbox-list-panel">
            <div className="inbox-filter">
              {['all', 'unread', 'read'].map(f => (
                <button
                  key={f}
                  className={`inbox-filter-btn ${filter === f ? 'active' : ''}`}
                  onClick={() => setFilter(f)}
                  data-testid={`filter-${f}`}
                >
                  {f === 'all' ? 'Alle' : f === 'unread' ? 'Ungelesen' : 'Gelesen'}
                  {f === 'unread' && unreadCount > 0 && <span className="filter-count">{unreadCount}</span>}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="inbox-loading">
                <div className="inbox-spinner"></div>
                <p>Laden...</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="inbox-empty">
                <i className="fas fa-inbox"></i>
                <p>{filter === 'unread' ? 'Keine ungelesenen Anfragen' : 'Keine Anfragen vorhanden'}</p>
              </div>
            ) : (
              <div className="inbox-list" data-testid="contact-list">
                {filtered.map(contact => (
                  <div
                    key={contact.id}
                    className={`inbox-item ${!contact.read ? 'unread' : ''} ${selected?.id === contact.id ? 'selected' : ''}`}
                    onClick={() => handleOpen(contact)}
                    data-testid={`contact-item-${contact.id}`}
                  >
                    <div className="inbox-avatar">
                      {(contact.name || 'A')[0].toUpperCase()}
                    </div>
                    <div className="inbox-item-info">
                      <div className="inbox-item-top">
                        <strong className="inbox-item-name">{contact.name}</strong>
                        <span className="inbox-item-date">{formatDate(contact.createdAt)}</span>
                      </div>
                      <div className="inbox-item-email">{contact.email}</div>
                      <div className="inbox-item-subject">{contact.subject || contact.message?.substring(0, 50)}</div>
                    </div>
                    {contact.notificationFailed && (
                      <i
                        className="fas fa-triangle-exclamation inbox-notify-failed"
                        title="Benachrichtigung fehlgeschlagen"
                        data-testid={`notify-failed-${contact.id}`}
                      ></i>
                    )}
                    {!contact.read && <div className="inbox-unread-dot"></div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Detail panel */}
          <div className="inbox-detail-panel">
            {selected ? (
              <div className="inbox-detail" data-testid="contact-detail">
                <div className="inbox-detail-header">
                  <div className="inbox-detail-avatar">
                    {(selected.name || 'A')[0].toUpperCase()}
                  </div>
                  <div className="inbox-detail-meta">
                    <h2>{selected.name}</h2>
                    <a href={safeMailto(selected.email)} className="inbox-detail-email">
                      <i className="fas fa-envelope"></i> {selected.email}
                    </a>
                    <span className="inbox-detail-date">
                      <i className="fas fa-clock"></i> {formatDate(selected.createdAt)}
                    </span>
                  </div>
                  <div className="inbox-detail-actions">
                    <a
                      href={safeMailto(selected.email, `Re: ${selected.subject || ''}`)}
                      className="btn-reply"
                      data-testid="reply-btn"
                    >
                      <i className="fas fa-reply"></i> Antworten
                    </a>
                    <button
                      className="btn-delete"
                      onClick={(e) => handleDelete(selected.id, e)}
                      data-testid="delete-btn"
                    >
                      <i className="fas fa-trash"></i>
                    </button>
                  </div>
                </div>

                {selected.subject && (
                  <div className="inbox-detail-subject">
                    <i className="fas fa-tag"></i> {selected.subject}
                  </div>
                )}

                <div className="inbox-detail-message">
                  {selected.message}
                </div>

                {selected.attachments && (
                  <div className="inbox-detail-attachments">
                    <h4><i className="fas fa-paperclip"></i> Anhänge</h4>
                    {parseAttachments(selected.attachments).map((file, i) => (
                      <button
                        key={i}
                        className="inbox-attachment"
                        onClick={() => handleAttachmentDownload(file)}
                        disabled={downloadingFile === file}
                        title="Datei herunterladen (mit Server-Scan)"
                      >
                        <i className="fas fa-file-download"></i>
                        {downloadingFile === file ? 'Prüfe & lade...' : originalFilename(file)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="inbox-detail-empty">
                <i className="fas fa-envelope-open-text"></i>
                <p>Anfrage auswählen zum Lesen</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default ContactInbox;
