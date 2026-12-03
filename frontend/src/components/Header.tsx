import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';

const Header: React.FC = () => {
  const content = useContent() as any;
  const { getLogo, colorMode, setColorMode } = useTheme() as any;
  const { i18n } = useTranslation();
  const { getFeatureEnabled } = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const { brand, navLinks = [] } = content.header || {};
  const blockVisibility = Array.isArray(content.blockOrder)
    ? Object.fromEntries(content.blockOrder.map((b: any) => [b.id, b.enabled !== false]))
    : {};

  const visibleNavLinks = navLinks.filter((link: any) => {
    const sectionId = String(link.href || '').replace('#', '');
    if (sectionId && blockVisibility[sectionId] === false) return false;
    if (link.href === '#blog') return getFeatureEnabled('feature.blog.enabled', true);
    if (link.href === '#portfolio') return getFeatureEnabled('feature.portfolio.enabled', true);
    return true;
  });

  const [isSticky, setIsSticky] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  // 'auto' resolves to whatever the OS prefers (see ThemeContext's applyColorMode) - the
  // toggle's own visual state must follow that resolution, not just the literal 'dark' value.
  const isDark = colorMode === 'dark' || (colorMode === 'auto' && systemPrefersDark);
  const NEXT_COLOR_MODE: Record<string, string> = { light: 'dark', dark: 'auto', auto: 'light' };
  const COLOR_MODE_ICON: Record<string, string> = { light: 'fa-sun', dark: 'fa-moon', auto: 'fa-adjust' };
  const COLOR_MODE_TITLE: Record<string, string> = {
    light: 'Hellmodus aktiv – Klick für Dunkelmodus',
    dark: 'Dunkelmodus aktiv – Klick für Automatisch',
    auto: 'Automatisch (Systemeinstellung) – Klick für Hellmodus',
  };
  const [logoBroken, setLogoBroken] = useState(false);
  const currentLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const isHomePage = location.pathname === '/';

  const logo = getLogo() as any;
  const logoDisplay = logo?.display || 'both';
  const logoPosition = logo?.position || 'left';
  const logoSize = Number.isFinite(logo?.size) ? logo.size : 42;
  const showLogoImage = (logoDisplay === 'logo' || logoDisplay === 'both') && logo?.url && !logoBroken;
  const showLogoText = logoDisplay === 'text' || logoDisplay === 'both' || !showLogoImage;

  useEffect(() => {
    const handleScroll = () => setIsSticky(window.scrollY > 100);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    setLogoBroken(false);
  }, [logo?.url]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const scrollTo = (id: string) => {
    if (!isHomePage) {
      navigate(`/${id}`);
      setIsMobileOpen(false);
      return;
    }

    document.querySelector(id)?.scrollIntoView({ behavior: 'smooth' });
    setIsMobileOpen(false);
  };

  const toggleLanguage = () => {
    const newLang = currentLang === 'de' ? 'en' : 'de';
    i18n.changeLanguage(newLang);
  };

  return (
    <header className={`header ${isSticky ? 'sticky' : ''} ${!isHomePage ? 'solid' : ''}`}>
      <div className="container header-container">
        <a
          href="#hero"
          className="logo"
          onClick={(e) => {
            e.preventDefault();
            scrollTo('#hero');
          }}
        >
          <span className={`logo-combo logo-pos-${logoPosition}`}>
            {showLogoImage && (
              <img
                src={logo.url}
                alt={logo.text}
                className="logo-image"
                style={{ width: `${logoSize}px`, height: `${logoSize}px`, objectFit: 'contain' }}
                onError={() => setLogoBroken(true)}
              />
            )}
            {showLogoText && <span className="logo-text-label">{brand || logo?.text || 'CreativeSpace'}</span>}
          </span>
        </a>

        <nav className={`nav ${isMobileOpen ? 'active' : ''}`}>
          <ul>
            {visibleNavLinks.map((link: any, i: number) => (
              <li key={i}>
                <a
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollTo(link.href);
                  }}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            className="lang-toggle"
            onClick={toggleLanguage}
            title={currentLang === 'de' ? 'Switch to English' : 'Zu Deutsch wechseln'}
            data-testid="language-toggle"
          >
            <img
              src={currentLang === 'de' ? '/flags/en.svg' : '/flags/de.svg'}
              alt={currentLang === 'de' ? 'English' : 'Deutsch'}
              className="lang-flag"
            />
            {currentLang === 'de' ? 'EN' : 'DE'}
          </button>

          <button
            className={`dark-mode-toggle ${isDark ? 'active' : ''}`}
            onClick={() => setColorMode(NEXT_COLOR_MODE[colorMode] || 'light')}
            title={COLOR_MODE_TITLE[colorMode] || COLOR_MODE_TITLE.light}
          >
            <span className="toggle-track">
              <span className="toggle-thumb">
                <i className={`fas ${COLOR_MODE_ICON[colorMode] || 'fa-sun'}`}></i>
              </span>
            </span>
          </button>

          <button
            className="mobile-menu-btn"
            onClick={() => setIsMobileOpen(!isMobileOpen)}
          >
            <i className={`fas ${isMobileOpen ? 'fa-times' : 'fa-bars'}`}></i>
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
