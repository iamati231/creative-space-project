import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { prefersReducedMotion } from '../utils/aosConfig';
import { isHashLink, safeHref, safeMediaSrc } from '../utils/safeUrl';

type HeaderVariant = 'classic' | 'floating' | 'minimal';

const FOCUSABLE = 'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"])';

const Header: React.FC = () => {
  const content = useContent() as any;
  const { getLogo, colorMode, setColorMode } = useTheme() as any;
  const { i18n } = useTranslation();
  const { getUiSetting, getFeatureEnabled } = useSettings() as any;
  const location = useLocation();
  const navigate = useNavigate();
  const { brand, navLinks = [] } = content.header || {};
  const blockVisibility = Array.isArray(content.blockOrder)
    ? Object.fromEntries(content.blockOrder.map((b: any) => [b.id, b.enabled !== false]))
    : {};

  // header.variant is a BRANDING-category setting (SettingsSeeder.java) - only reachable via
  // getUiSetting('branding', ...); getSetting() only ever sees the SYSTEM category and would
  // silently fall back to 'floating' regardless of what the admin configured (bug: #28's own
  // "Admin -> Speichern -> Seiten-Reload" round-trip criterion didn't actually hold before this).
  const variant: HeaderVariant = getUiSetting('branding', 'header.variant', 'floating') as HeaderVariant;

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
  // 'auto' resolves to whatever the OS prefers — toggle visual state must follow that resolution.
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

  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleScroll = () => setIsSticky(window.scrollY > 100);
    window.addEventListener('scroll', handleScroll, { passive: true });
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

  // Close mobile menu on Escape, return focus to trigger button.
  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen]);

  // Move focus to first nav link when menu opens.
  useEffect(() => {
    if (!isMobileOpen) return;
    const first = navRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
  }, [isMobileOpen]);

  // Focus trap: cycle Tab/Shift+Tab within the open mobile nav.
  const handleNavKeyDown = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (!isMobileOpen || e.key !== 'Tab') return;
    const items = Array.from(
      navRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []
    );
    if (items.length === 0) return;
    if (e.shiftKey && document.activeElement === items[0]) {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (!e.shiftKey && document.activeElement === items[items.length - 1]) {
      e.preventDefault();
      items[0].focus();
    }
  }, [isMobileOpen]);

  const closeMenu = useCallback(() => {
    setIsMobileOpen(false);
    menuBtnRef.current?.focus();
  }, []);

  const scrollTo = (id: string) => {
    if (!isHomePage) {
      navigate(`/${id}`);
      closeMenu();
      return;
    }
    document.querySelector(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    closeMenu();
  };

  const toggleLanguage = () => {
    const newLang = currentLang === 'de' ? 'en' : 'de';
    i18n.changeLanguage(newLang);
  };

  const headerClasses = [
    'header',
    isSticky ? 'sticky' : '',
    !isHomePage ? 'solid' : '',
  ].filter(Boolean).join(' ');

  return (
    <header className={headerClasses} data-header-variant={variant}>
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
                src={safeMediaSrc(logo.url)}
                alt={logo.text}
                className="logo-image"
                style={{ width: `${logoSize}px`, height: `${logoSize}px`, objectFit: 'contain' }}
                onError={() => setLogoBroken(true)}
              />
            )}
            {showLogoText && <span className="logo-text-label">{brand || logo?.text || 'CreativeSpace'}</span>}
          </span>
        </a>

        {/* Desktop nav — hidden for Minimal variant via CSS */}
        <nav
          ref={navRef}
          id="mobile-nav"
          className={`nav ${isMobileOpen ? 'active' : ''}`}
          aria-label="Hauptnavigation"
          onKeyDown={handleNavKeyDown}
        >
          <ul>
            {visibleNavLinks.map((link: any, i: number) => (
              <li key={i}>
                <a
                  href={safeHref(link.href)}
                  onClick={(e) => {
                    if (!isHashLink(link.href)) return; // https:, mailto:, /seite ...: the browser follows the link itself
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

        <div className="header-controls">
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
            ref={menuBtnRef}
            className="mobile-menu-btn"
            aria-expanded={isMobileOpen}
            aria-controls="mobile-nav"
            aria-label={isMobileOpen ? 'Menü schließen' : 'Menü öffnen'}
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
