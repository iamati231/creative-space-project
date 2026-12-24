import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../context/SettingsContext';
import { prefersReducedMotion } from '../utils/aosConfig';
import { isHashLink, safeHref, safeMediaSrc } from '../utils/safeUrl';

type HeaderVariant = 'classic' | 'floating' | 'minimal';

/**
 * The icon of the colour scheme button: the sun for light, the moon for dark, a half filled disc for "as the system says". It is drawn here
 * and not set in the icon font, which is a request to another host: without it the button would be an empty circle.
 */
const ModeIcon: React.FC<{ mode: string }> = ({ mode }) => (
  <svg
    className="toggle-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {mode === 'dark' ? (
      <path d="M20.3 12.7A8.3 8.3 0 1 1 11.3 3.7A6.4 6.4 0 0 0 20.3 12.7z" />
    ) : mode === 'auto' ? (
      <>
        <circle cx="12" cy="12" r="8.2" />
        <path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z" fill="currentColor" />
      </>
    ) : (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
      </>
    )}
  </svg>
);

const FOCUSABLE = 'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"])';

interface HeaderProps {
  /** False where the page does not start with a hero: there is no dark band for the transparent header with white text to sit on. */
  overHero?: boolean;
}

const Header: React.FC<HeaderProps> = ({ overHero = true }) => {
  const content = useContent() as any;
  const { langOf = () => 'de' } = content;
  const { getLogo, colorMode, setColorMode } = useTheme() as any;
  const { t, i18n } = useTranslation('ui');
  const { getUiSetting, getFeatureEnabled } = useSettings() as any;
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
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
  const NEXT_COLOR_MODE: Record<string, string> = { light: 'dark', dark: 'auto', auto: 'light' };
  // The icon and the name are those of the mode that is set; one that is not one of the three (a value somebody wrote into the storage) is light.
  const mode = colorMode === 'dark' || colorMode === 'auto' ? colorMode : 'light';
  const [logoBroken, setLogoBroken] = useState(false);
  const currentLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  // One name for each button, in the language of the page. It is the aria-label alone: a title that repeats it makes NVDA say the new name twice each time it changes.
  const languageName = t('header.language');
  const colorModeName = t(`header.colorMode.${mode}`);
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

  // The menu is the navigation of a screen that is too narrow for the inline one (the breakpoint of App.css: 992px). A tablet that is turned
  // from portrait to landscape with the menu open would keep it as a card under the header, with no button to shut it, and the Tab key would stay
  // inside its links. The minimal header has the menu on every screen. The query is the stylesheet's own, `max-width: 992px`, so that nothing
  // falls between the two: with `min-width: 993px` a width of 992.5px (browser zoom) would draw the inline navigation and keep the menu open.
  useEffect(() => {
    if (variant === 'minimal') return;
    const compact = window.matchMedia('(max-width: 992px)');
    const shut = (e: MediaQueryListEvent) => { if (!e.matches) setIsMobileOpen(false); };
    compact.addEventListener('change', shut);
    return () => compact.removeEventListener('change', shut);
  }, [variant]);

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
    !isHomePage || !overHero ? 'solid' : '',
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
            {(() => {
              // Determine if the nav region is mixed (some links in a different language than the page root).
              // Use the original index in navLinks (not the filtered index) so the langOf path matches the flat key.
              const navLangs = visibleNavLinks.map((link: any) => langOf(`content.header.navLinks.${navLinks.indexOf(link)}.label`));
              const navMixed = navLangs.some((l: string) => l !== uiLang);
              return visibleNavLinks.map((link: any, i: number) => (
                <li key={i}>
                  <a
                    href={safeHref(link.href)}
                    lang={navMixed ? navLangs[i] : undefined}
                    onClick={(e) => {
                      if (!isHashLink(link.href)) return; // https:, mailto:, /seite ...: the browser follows the link itself
                      e.preventDefault();
                      scrollTo(link.href);
                    }}
                  >
                    {link.label}
                  </a>
                </li>
              ));
            })()}
          </ul>
        </nav>

        <div className="header-controls">
          {/* Language and colour scheme: one pill (App.css, .header-utility) at every width, and two buttons, each with a name of its own. */}
          <div className="header-utility">
            <button
              className="lang-toggle"
              onClick={toggleLanguage}
              aria-label={languageName}
              data-testid="language-toggle"
            >
              {/* Decoration for a screen reader (aria-hidden): the two letters say which language, and the name says it in words. The alt text stays, as on every image of the site. */}
              <img
                src={currentLang === 'de' ? '/flags/en.svg' : '/flags/de.svg'}
                alt={currentLang === 'de' ? 'English' : 'Deutsch'}
                aria-hidden="true"
                className="lang-flag"
              />
              {currentLang === 'de' ? 'EN' : 'DE'}
            </button>

            <button
              className="dark-mode-toggle"
              onClick={() => setColorMode(NEXT_COLOR_MODE[colorMode] || 'light')}
              aria-label={colorModeName}
            >
              <ModeIcon mode={mode} />
            </button>
          </div>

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
