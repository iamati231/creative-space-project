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
            to="/admin/blog"
            className={isActive('/admin/blog') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-blog"
          >
            <i className="fas fa-blog"></i>
            <span>Blog</span>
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
            to="/admin/seo"
            className={isActive('/admin/seo') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-seo"
          >
            <i className="fas fa-search"></i>
            <span>SEO</span>
          </Link>

          <Link
            to="/admin/contacts"
            className={isActive('/admin/contacts') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-contacts"
          >
            <i className="fas fa-inbox"></i>
            <span>Kontakt Inbox</span>
          </Link>

          <Link
            to="/admin/media"
            className={isActive('/admin/media') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-media"
          >
            <i className="fas fa-photo-video"></i>
            <span>Media Library</span>
          </Link>

          <Link
            to="/admin/audit"
            className={isActive('/admin/audit') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-audit"
          >
            <i className="fas fa-clipboard-list"></i>
            <span>Audit Log</span>
          </Link>

          <div className="nav-section-label">Editor Tools</div>

          <Link
            to="/admin/live-preview"
            className={isActive('/admin/live-preview') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-live-preview"
          >
            <i className="fas fa-eye"></i>
            <span>Live Preview</span>
          </Link>

          <Link
            to="/admin/page-builder"
            className={isActive('/admin/page-builder') ? 'nav-item active' : 'nav-item'}
            data-testid="admin-nav-page-builder"
          >
            <i className="fas fa-th-large"></i>
            <span>Page Builder</span>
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
