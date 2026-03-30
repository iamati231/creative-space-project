import React, { useState, useEffect } from "react";
import { useContent } from "../context/ContentContext";
import { useTheme } from "../context/ThemeContext";
import { useTranslation } from 'react-i18next';

const Header = () => {
  const content = useContent();
  const { getLogo } = useTheme();
  const { i18n } = useTranslation();
  const { brand, navLinks } = content.header;
  const [isSticky, setIsSticky] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  const logo = getLogo();

  useEffect(() => {
    const handleScroll = () => setIsSticky(window.scrollY > 100);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollTo = (id) => {
    document.querySelector(id)?.scrollIntoView({ behavior: "smooth" });
    setIsMobileOpen(false);
  };

  const toggleDark = () => {
    const newTheme = !isDark;
    setIsDark(newTheme);
    document.documentElement.setAttribute(
      "data-theme",
      newTheme ? "dark" : "light",
    );
  };

  const toggleLanguage = () => {
    const newLang = i18n.language === 'de' ? 'en' : 'de';
    i18n.changeLanguage(newLang);
  };

  return (
    <header className={`header ${isSticky ? "sticky" : ""}`}>
      <div className="container header-container">
        <a
          href="#hero"
          className="logo"
          onClick={(e) => {
            e.preventDefault();
            scrollTo("#hero");
          }}
        >
          {logo && logo.url ? (
            <img src={logo.url} alt={logo.text} className="logo-image" />
          ) : (
            <span>{logo?.text || brand}</span>
          )}
        </a>

        <nav className={`nav ${isMobileOpen ? "active" : ""}`}>
          <ul>
            {navLinks.map((link, i) => (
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

        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <button
            className="lang-toggle"
            onClick={toggleLanguage}
            title={i18n.language === 'de' ? 'Switch to English' : 'Zu Deutsch wechseln'}
            data-testid="language-toggle"
          >
            {i18n.language === 'de' ? '🇬🇧 EN' : '🇩🇪 DE'}
          </button>

          <button
            className={`dark-mode-toggle ${isDark ? "active" : ""}`}
            onClick={toggleDark}
            title={isDark ? "Hellmodus" : "Dunkelmodus"}
          >
            <span className="toggle-track">
              <span className="toggle-thumb">
                <i className={`fas ${isDark ? "fa-sun" : "fa-moon"}`}></i>{" "}
                {/* ✅ korrigiert */}
              </span>
            </span>
          </button>

          <button
            className="mobile-menu-btn"
            onClick={() => setIsMobileOpen(!isMobileOpen)}
          >
            <i className={`fas ${isMobileOpen ? "fa-times" : "fa-bars"}`}></i>
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
