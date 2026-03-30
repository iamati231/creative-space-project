import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AdminLayout from './AdminLayout';
import './AdminDashboard.css';

function AdminDashboard() {
  const { t } = useTranslation();

  // Health Check Status
  const healthChecks = [
    { 
      name: t('admin.branding'), 
      status: 'ok', 
      icon: 'fa-palette',
      color: '#6366f1',
      link: '/admin/branding',
      description: 'Logo und Farben konfiguriert'
    },
    { 
      name: t('admin.content'), 
      status: 'ok', 
      icon: 'fa-file-alt',
      color: '#8b5cf6',
      link: '/admin/content',
      description: 'Alle Inhalte vorhanden'
    },
    { 
      name: t('admin.settings'), 
      status: 'ok', 
      icon: 'fa-cog',
      color: '#ec4899',
      link: '/admin/settings',
      description: 'System konfiguriert'
    },
    { 
      name: 'Mehrsprachigkeit', 
      status: 'ok', 
      icon: 'fa-language',
      color: '#10b981',
      link: '/admin/branding',
      description: 'DE & EN verfügbar'
    },
  ];

  return (
    <AdminLayout>
      <div className="dashboard-page">
        <h1>{t('admin.dashboard')}</h1>
        <p className="page-subtitle">{t('admin.welcome')}</p>

        {/* Health Check Section */}
        <div className="health-check-section">
          <h2><i className="fas fa-heartbeat"></i> {t('admin.health.title')}</h2>
          <div className="health-grid">
            {healthChecks.map((check, index) => (
              <div key={index} className={`health-card ${check.status}`}>
                <div className="health-icon" style={{ background: check.color }}>
                  <i className={`fas ${check.icon}`}></i>
                </div>
                <div className="health-info">
                  <h3>{check.name}</h3>
                  <p>{check.description}</p>
                  <span className={`status-badge ${check.status}`}>
                    {check.status === 'ok' ? '✅ OK' : 
                     check.status === 'warning' ? '⚠️ Warnung' : '❌ Fehler'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="quick-actions-section">
          <h2><i className="fas fa-bolt"></i> {t('admin.quickActions')}</h2>
          <div className="dashboard-grid">
            <Link to="/admin/branding" className="dashboard-card">
              <div className="card-icon" style={{ background: '#6366f1' }}>
                <i className="fas fa-palette"></i>
              </div>
              <div className="card-content">
                <h3>{t('admin.branding')}</h3>
                <p>Logo, Farben und Design-Einstellungen</p>
              </div>
            </Link>

            <Link to="/admin/content" className="dashboard-card">
              <div className="card-icon" style={{ background: '#8b5cf6' }}>
                <i className="fas fa-file-alt"></i>
              </div>
              <div className="card-content">
                <h3>{t('admin.content')}</h3>
                <p>Texte und Inhalte bearbeiten</p>
              </div>
            </Link>

            <Link to="/admin/settings" className="dashboard-card">
              <div className="card-icon" style={{ background: '#ec4899' }}>
                <i className="fas fa-cog"></i>
              </div>
              <div className="card-content">
                <h3>{t('admin.settings')}</h3>
                <p>System- und Kontakt-Einstellungen</p>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default AdminDashboard;
