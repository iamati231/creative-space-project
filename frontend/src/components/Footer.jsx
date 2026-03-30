import React from 'react';
import { useContent } from '../context/ContentContext';

const Footer = () => {
  const content = useContent();
  const { brand, tagline, navLinks, socials, copyright } = content.footer;

  const scrollTo = (e, href) => {
    e.preventDefault();
    document.querySelector(href)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <footer>
      <div className="container">
        <div className="footer-content">

          {/* Brand */}
          <div className="footer-brand">
            <h3>{brand}</h3>
            <p>{tagline}</p>
            <div className="social-links">
              {socials.map((s, i) => (
                <a key={i} href={s.href} className="social-link">
                  <i className={s.icon}></i>
                </a>
              ))}
            </div>
          </div>

          {/* Navigation */}
          <nav className="footer-nav">
            {navLinks.map((link, i) => (
              <a
                key={i}
                href={link.href}
                onClick={(e) => scrollTo(e, link.href)}
              >
                {link.label}
              </a>
            ))}
          </nav>

        </div>

        <div className="footer-bottom">
          <p>{copyright}</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
