import React, { useEffect, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import './AuditLogViewer.css';

type AuditLogEntry = {
  id: number;
  action?: string;
  entityType?: string;
  entityId?: string;
  details?: string;
  performedBy?: string;
  oldValue?: string;
  newValue?: string;
  createdAt?: string;
};

const ACTION_COLORS: Record<string, string> = {
  SETTING_UPDATE:   'alv-badge--update',
  SETTING_DRAFT_SAVE: 'alv-badge--draft',
  SETTING_PUBLISH:  'alv-badge--publish',
  ASSET_UPLOAD:     'alv-badge--upload',
  ASSET_DELETE:     'alv-badge--delete',
  USER_CREATE:      'alv-badge--create',
  USER_UPDATE:      'alv-badge--update',
  USER_DELETE:      'alv-badge--delete',
  LOGIN:            'alv-badge--info',
  LOGOUT:           'alv-badge--info',
};

function actionBadgeClass(action?: string): string {
  if (!action) return 'alv-badge--info';
  return ACTION_COLORS[action] ?? 'alv-badge--info';
}

function formatDateTime(iso?: string): { date: string; time: string } {
  if (!iso) return { date: '-', time: '' };
  const d = new Date(iso);
  const date = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return { date, time };
}

const AuditLogViewer: React.FC = () => {
  const { token } = useAuth() as any;
  const [logs, setLogs]       = useState<AuditLogEntry[]>([]);
  const [filtered, setFiltered] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [search, setSearch]   = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);

  useEffect(() => { loadLogs(); }, []);

  useEffect(() => {
    const q = search.toLowerCase();
    if (!q) { setFiltered(logs); return; }
    setFiltered(logs.filter(l =>
      [l.action, l.entityType, l.entityId, l.details, l.performedBy]
        .some(v => v?.toLowerCase().includes(q))
    ));
  }, [search, logs]);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/audit-logs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error();
      const payload = await res.json();
      setLogs(payload?.data || []);
    } catch {
      setMessage('❌ Audit Logs konnten nicht geladen werden');
    } finally {
      setLoading(false);
    }
  };

  const toggleRow = (id: number) => setExpanded(prev => (prev === id ? null : id));

  return (
    <AdminLayout>
      <div className="alv-page">
        <div className="alv-header">
          <div>
            <h1>Audit Log</h1>
            <p className="page-subtitle">Nachvollziehbare Admin-Aktionen (letzte 200 Einträge)</p>
          </div>
          <button className="btn-secondary" onClick={loadLogs}>↺ Aktualisieren</button>
        </div>

        {message && <div className="save-message">{message}</div>}

        <div className="alv-toolbar">
          <input
            className="setting-input"
            type="text"
            placeholder="Suchen nach Aktion, Benutzer, Entity…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <span className="alv-count">{filtered.length} Einträge</span>
        </div>

        {loading ? (
          <p>Laden…</p>
        ) : (
          <div className="alv-table-wrap">
            <table className="alv-table">
              <thead>
                <tr>
                  <th>Aktion</th>
                  <th>Entity</th>
                  <th>Benutzer</th>
                  <th>Datum</th>
                  <th>Uhrzeit</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr><td colSpan={6} className="alv-empty">Keine Einträge vorhanden.</td></tr>
                )}
                {filtered.map(log => {
                  const { date, time } = formatDateTime(log.createdAt);
                  const isOpen = expanded === log.id;
                  const hasDetails = log.details || log.oldValue || log.newValue;
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        className={`alv-row${isOpen ? ' alv-row--open' : ''}${hasDetails ? ' alv-row--clickable' : ''}`}
                        onClick={() => hasDetails && toggleRow(log.id)}
                      >
                        <td>
                          <span className={`alv-badge ${actionBadgeClass(log.action)}`}>
                            {log.action ?? '-'}
                          </span>
                        </td>
                        <td>
                          <span className="alv-entity-type">{log.entityType ?? '-'}</span>
                          {log.entityId && <span className="alv-entity-id"> · {log.entityId}</span>}
                        </td>
                        <td className="alv-user">{log.performedBy ?? 'system'}</td>
                        <td className="alv-date">{date}</td>
                        <td className="alv-time">{time}</td>
                        <td className="alv-expand-cell">
                          {hasDetails && (
                            <span className="alv-expand-icon">{isOpen ? '▲' : '▼'}</span>
                          )}
                        </td>
                      </tr>
                      {isOpen && hasDetails && (
                        <tr className="alv-detail-row">
                          <td colSpan={6}>
                            <div className="alv-detail">
                              {log.details && (
                                <div className="alv-detail-section">
                                  <span className="alv-detail-label">Details</span>
                                  <span className="alv-detail-value">{log.details}</span>
                                </div>
                              )}
                              {(log.oldValue !== undefined && log.oldValue !== null) && (
                                <div className="alv-detail-section">
                                  <span className="alv-detail-label">Alter Wert</span>
                                  <span className="alv-detail-value alv-detail-value--old">
                                    {log.oldValue || <em>(leer)</em>}
                                  </span>
                                </div>
                              )}
                              {(log.newValue !== undefined && log.newValue !== null) && (
                                <div className="alv-detail-section">
                                  <span className="alv-detail-label">Neuer Wert</span>
                                  <span className="alv-detail-value alv-detail-value--new">
                                    {log.newValue || <em>(leer)</em>}
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default AuditLogViewer;
