import React from 'react';
import { useContent } from '../context/ContentContext';
import { useSettings } from '../context/SettingsContext';
import { prefersReducedMotion } from '../utils/aosConfig';

const Footer: React.FC = () => {
  const content = useContent() as any;
  const { getFeatureEnabled } = useSettings();
  const { brand, tagline, navLinks = [], socials = [], copyright } = content.footer || {};
  const visibleNavLinks = navLinks.filter((link: any) => {
    if (link.href === '#blog') return getFeatureEnabled('feature.blog.enabled', true);
    if (link.href === '#portfolio') return getFeatureEnabled('feature.portfolio.enabled', true);
    return true;
  });

  const scrollTo = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault();
    document.querySelector(href)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <footer>
      <div className="container">
        <div className="footer-content">
          <div className="footer-brand">
            <h3>{brand}</h3>
            <p>{tagline}</p>
            <div className="social-links">
              {socials.map((s: any, i: number) => (
                <a key={i} href={s.href} className="social-link">
                  <i className={s.icon}></i>
                </a>
              ))}
            </div>
          </div>

          <nav className="footer-nav">
            {visibleNavLinks.map((link: any, i: number) => (
              <a key={i} href={link.href} onClick={(e) => scrollTo(e, link.href)}>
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
