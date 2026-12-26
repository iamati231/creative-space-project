import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import './AdminLayout.css';
import './admin-shared.css';

type NavItem = {
  to: string;
  icon: string;
  label: string;
  testId: string;
};

type AdminLayoutProps = {
  children: React.ReactNode;
  /** Asked before logout, `false` stays: logout takes the login, and with it whatever the page holds. */
  beforeLogout?: () => boolean;
};

const AdminLayout: React.FC<AdminLayoutProps> = ({ children, beforeLogout }) => {
  const { logout } = useAuth() as any;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems = useMemo<NavItem[]>(() => ([
    { to: '/admin/dashboard', icon: 'fas fa-home', label: t('admin.dashboard'), testId: 'admin-nav-dashboard' },
    { to: '/admin/branding', icon: 'fas fa-palette', label: t('admin.branding'), testId: 'admin-nav-branding' },
    { to: '/admin/content', icon: 'fas fa-file-alt', label: t('admin.content'), testId: 'admin-nav-content' },
    { to: '/admin/blog', icon: 'fas fa-blog', label: 'Blog', testId: 'admin-nav-blog' },
    { to: '/admin/pages', icon: 'fas fa-copy', label: 'Seiten', testId: 'admin-nav-pages' },
    { to: '/admin/settings', icon: 'fas fa-cog', label: t('admin.settings'), testId: 'admin-nav-settings' },
    { to: '/admin/seo', icon: 'fas fa-search', label: 'SEO', testId: 'admin-nav-seo' },
    { to: '/admin/contacts', icon: 'fas fa-inbox', label: 'Kontakt Inbox', testId: 'admin-nav-contacts' },
    { to: '/admin/media', icon: 'fas fa-photo-video', label: 'Media Library', testId: 'admin-nav-media' },
    { to: '/admin/audit', icon: 'fas fa-clipboard-list', label: 'Audit Log', testId: 'admin-nav-audit' },
    { to: '/admin/users', icon: 'fas fa-users', label: 'Benutzer', testId: 'admin-nav-users' },
  ]), [t]);

  const editorTools: NavItem[] = [
    { to: '/admin/live-preview', icon: 'fas fa-eye', label: 'Live Preview', testId: 'admin-nav-live-preview' },
    { to: '/admin/page-builder', icon: 'fas fa-th-large', label: 'Page Builder', testId: 'admin-nav-page-builder' },
  ];

  const allItems = [...navItems, ...editorTools];
  const activeItem = allItems.find((item) => location.pathname === item.to);

  const handleLogout = () => {
    if (beforeLogout && !beforeLogout()) return;
    logout();
    navigate('/admin/login');
  };

  const isActive = (path: string) => location.pathname === path;

  const closeMobileNav = () => setMobileNavOpen(false);

  return (
    <div className="admin-layout">
      <aside className={`admin-sidebar ${mobileNavOpen ? 'is-open' : ''}`}>
        <div className="sidebar-header">
          <h2>Admin Panel</h2>
          <p>CreativeSpace</p>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={isActive(item.to) ? 'nav-item active' : 'nav-item'}
              data-testid={item.testId}
              onClick={closeMobileNav}
            >
              <i className={item.icon}></i>
              <span>{item.label}</span>
            </Link>
          ))}

          <div className="nav-section-label">Editor Tools</div>

          {editorTools.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={isActive(item.to) ? 'nav-item active' : 'nav-item'}
              data-testid={item.testId}
              onClick={closeMobileNav}
            >
              <i className={item.icon}></i>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button onClick={handleLogout} className="btn-logout" data-testid="admin-logout-btn">
            <i className="fas fa-sign-out-alt"></i>
            <span>{t('admin.logout')}</span>
          </button>
        </div>
      </aside>

      {mobileNavOpen && <button className="admin-overlay" onClick={closeMobileNav} aria-label="Navigation schließen" />}

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="topbar-left">
            <button
              className="topbar-menu-btn"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Menü umschalten"
            >
              <i className="fas fa-bars"></i>
            </button>
            <div className="topbar-title-block">
              <p className="topbar-kicker">Administration</p>
              <h1>{activeItem?.label || 'Übersicht'}</h1>
            </div>
          </div>

          <Link to="/" className="topbar-link" target="_blank" rel="noreferrer">
            <i className="fas fa-external-link-alt"></i>
            <span>Website öffnen</span>
          </Link>
        </header>

        <div className="admin-content">
          {children}
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
