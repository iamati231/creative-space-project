import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AdminLayout from './AdminLayout';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import './AdminDashboard.css';

type StatusCard = {
  label: string;
  status: 'ok' | 'warning';
  details: string;
  icon: string;
};

const AdminDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { getFeatureEnabled, getContactNumber, getSetting } = useSettings() as any;
  const { branding } = useTheme() as any;

  const statuses: StatusCard[] = [
    {
      label: 'System',
      status: getSetting('site.name', '').length > 0 ? 'ok' : 'warning',
      details: getSetting('site.tagline', 'Kein Slogan gesetzt'),
      icon: 'fa-server',
    },
    {
      label: 'Blog Feature',
      status: getFeatureEnabled('feature.blog.enabled', true) ? 'ok' : 'warning',
      details: getFeatureEnabled('feature.blog.enabled', true) ? 'Aktiv' : 'Deaktiviert',
      icon: 'fa-blog',
    },
    {
      label: 'Portfolio Feature',
      status: getFeatureEnabled('feature.portfolio.enabled', true) ? 'ok' : 'warning',
      details: getFeatureEnabled('feature.portfolio.enabled', true) ? 'Aktiv' : 'Deaktiviert',
      icon: 'fa-images',
    },
    {
      label: 'Upload Feature',
      status: getFeatureEnabled('feature.contact.upload.enabled', true) ? 'ok' : 'warning',
      details: `Max ${getContactNumber('contact.max.files', 5)} Dateien · ${getContactNumber('contact.max.file.size.mb', 10)}MB`,
      icon: 'fa-paperclip',
    },
  ];

  const quickActions = [
    { to: '/admin/content', icon: 'fa-file-alt', title: 'Content (DE/EN)', text: 'Inhalte split-view bearbeiten & übersetzen', color: '#8b5cf6' },
    { to: '/admin/branding', icon: 'fa-palette', title: 'Branding', text: 'Logo, Favicon, Farben, Typografie', color: '#6366f1' },
    { to: '/admin/settings', icon: 'fa-cog', title: 'Einstellungen', text: 'System, Kontakt und Feature-Flags', color: '#ec4899' },
  ];

  return (
    <AdminLayout>
      <div className="dashboard-page">
        <h1>{t('admin.dashboard')}</h1>
        <p className="page-subtitle">{t('admin.welcome')}</p>

        <div className="health-check-section">
          <h2><i className="fas fa-heartbeat"></i> Status</h2>
          <div className="health-grid">
            {statuses.map((item) => (
              <div key={item.label} className={`health-card ${item.status}`}>
                <div className="health-icon"><i className={`fas ${item.icon}`}></i></div>
                <div className="health-info">
                  <h3>{item.label}</h3>
                  <p>{item.details}</p>
                  <span className={`status-badge ${item.status}`}>{item.status === 'ok' ? '✅ OK' : '⚠️ Prüfen'}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="quick-actions-section">
          <h2><i className="fas fa-bolt"></i> {t('admin.quickActions')}</h2>
          <div className="dashboard-grid">
            {quickActions.map((action) => (
              <Link key={action.to} to={action.to} className="dashboard-card">
                <div className="card-icon" style={{ background: action.color }}>
                  <i className={`fas ${action.icon}`}></i>
                </div>
                <div className="card-content">
                  <h3>{action.title}</h3>
                  <p>{action.text}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="quick-actions-section">
          <h2><i className="fas fa-eye"></i> Live-Kontext</h2>
          <div className="health-grid">
            <div className="health-card ok">
              <div className="health-icon"><i className="fas fa-quote-right"></i></div>
              <div className="health-info">
                <h3>Site Tagline</h3>
                <p>{getSetting('site.tagline', 'Nicht gesetzt')}</p>
              </div>
            </div>
            <div className="health-card ok">
              <div className="health-icon"><i className="fas fa-signature"></i></div>
              <div className="health-info">
                <h3>Logo Text</h3>
                <p>{branding?.['branding.logoText'] || 'CreativeSpace'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
};

export default AdminDashboard;
