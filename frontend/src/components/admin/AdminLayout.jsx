import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import './AdminLayout.css';

function AdminLayout({ children }) {
  const { logout } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  const isActive = (path) => location.pathname === path;

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="sidebar-header">
          <h2>Admin Panel</h2>
          <p>CreativeSpace</p>
        </div>

        <nav className="sidebar-nav">
          <Link 
            to="/admin/dashboard" 
            className={isActive('/admin/dashboard') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-dashboard"
          >
            <i className="fas fa-home"></i>
            <span>{t('admin.dashboard')}</span>
          </Link>
          
          <Link 
            to="/admin/branding" 
            className={isActive('/admin/branding') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-branding"
          >
            <i className="fas fa-palette"></i>
            <span>{t('admin.branding')}</span>
          </Link>

          <Link 
            to="/admin/content" 
            className={isActive('/admin/content') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-content"
          >
            <i className="fas fa-file-alt"></i>
            <span>{t('admin.content')}</span>
          </Link>

          <Link 
            to="/admin/settings" 
            className={isActive('/admin/settings') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-settings"
          >
            <i className="fas fa-cog"></i>
            <span>{t('admin.settings')}</span>
          </Link>

          <Link 
            to="/admin/translations" 
            className={isActive('/admin/translations') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-translations"
          >
            <i className="fas fa-language"></i>
            <span>Übersetzungen</span>
          </Link>
        </nav>

        <div className="sidebar-footer">
          <button onClick={handleLogout} className="btn-logout" data-testid="admin-logout-btn">
            <i className="fas fa-sign-out-alt"></i>
            <span>{t('admin.logout')}</span>
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <div className="admin-content">
          {children}
        </div>
      </main>
    </div>
  );
}

export default AdminLayout;
