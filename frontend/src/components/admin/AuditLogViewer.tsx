import React, { useEffect, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';

type AuditLogEntry = {
  id: number;
  action?: string;
  entityType?: string;
  entityId?: string;
  details?: string;
  createdAt?: string;
};

const AuditLogViewer: React.FC = () => {
  const { token } = useAuth() as any;
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadLogs();
  }, []);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/audit-logs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Fehler beim Laden');
      const payload = await response.json();
      setLogs(payload?.data || []);
    } catch {
      setMessage('❌ Audit Logs konnten nicht geladen werden');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AdminLayout>
      <div className="settings-editor-page">
        <h1>Audit Log</h1>
        <p className="page-subtitle">Nachvollziehbare Admin-Aktionen (letzte 200 Einträge)</p>
        {message && <div className="save-message">{message}</div>}
        {loading ? <p>Laden...</p> : (
          <div className="settings-list">
            {logs.map((log) => (
              <div key={log.id} className="setting-item">
                <div className="setting-info">
                  <label className="setting-label">{log.action} • {log.entityType}</label>
                  <p className="setting-description">{log.entityId || '-'} • {log.details || '-'}</p>
                </div>
                <div className="setting-control">
                  <span>{log.createdAt ? new Date(log.createdAt).toLocaleString('de-DE') : '-'}</span>
                </div>
              </div>
            ))}
            {logs.length === 0 && <p>Keine Einträge vorhanden.</p>}
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default AuditLogViewer;
