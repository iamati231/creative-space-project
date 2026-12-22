import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import './PagesManager.css';

type PageState = 'DRAFT' | 'PUBLISHED' | 'PUBLISHED_WITH_DRAFT' | 'UNPUBLISHED';

interface PageSummary {
  id: number;
  state: PageState;
  version: number;
  activeSlug: string;
  activeHome: boolean;
  activeTitle: string;
  draftTitle: string | null;
  draftSlug: string | null;
  lastModified: string;
}

const STATE_LABEL: Record<PageState, string> = {
  DRAFT: 'Entwurf',
  PUBLISHED: 'Veröffentlicht',
  PUBLISHED_WITH_DRAFT: 'Veröffentl. + Entwurf',
  UNPUBLISHED: 'Unveröffentlicht',
};

const STATE_CLASS: Record<PageState, string> = {
  DRAFT: 'pm-badge--draft',
  PUBLISHED: 'pm-badge--published',
  PUBLISHED_WITH_DRAFT: 'pm-badge--mixed',
  UNPUBLISHED: 'pm-badge--unpublished',
};

function PagesManager() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.pagesList(token)
      .then((r: any) => setPages(r.data ?? []))
      .catch(() => setError('Seiten konnten nicht geladen werden.'))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) return <AdminLayout><div className="pm-loading">Laden…</div></AdminLayout>;

  return (
    <AdminLayout>
      <div className="pm-page">
        <div className="pm-header">
          <div>
            <h1>Seiten</h1>
            <p className="page-subtitle">Alle Seiten verwalten, bearbeiten und veröffentlichen.</p>
          </div>
          <button className="pm-btn pm-btn--primary" onClick={() => navigate('/admin/pages/new')}>
            <i className="fas fa-plus" /> Neue Seite
          </button>
        </div>

        {error && <div className="pm-error">{error}</div>}

        {pages.length === 0 && !error ? (
          <div className="pm-empty">
            <i className="fas fa-file" />
            <p>Noch keine Seiten vorhanden.</p>
            <button className="pm-btn pm-btn--primary" onClick={() => navigate('/admin/pages/new')}>
              Erste Seite erstellen
            </button>
          </div>
        ) : (
          <table className="pm-table">
            <thead>
              <tr>
                <th>Titel</th>
                <th>Slug</th>
                <th>Status</th>
                <th>Zuletzt geändert</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id} className="pm-row">
                  <td>
                    <span className="pm-title">{p.activeTitle || p.draftTitle}</span>
                    {p.activeHome && <span className="pm-home-badge" title="Startseite">🏠</span>}
                  </td>
                  <td><code className="pm-slug">/{p.activeSlug || p.draftSlug}</code></td>
                  <td>
                    <span className={`pm-badge ${STATE_CLASS[p.state]}`}>
                      {STATE_LABEL[p.state]}
                    </span>
                  </td>
                  <td className="pm-date">
                    {p.lastModified ? new Date(p.lastModified).toLocaleString('de-DE') : '—'}
                  </td>
                  <td>
                    <button className="pm-btn pm-btn--sm" onClick={() => navigate(`/admin/pages/${p.id}`)}>
                      Bearbeiten
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminLayout>
  );
}

export default PagesManager;
