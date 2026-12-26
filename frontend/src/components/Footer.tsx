import React from 'react';
import { useContent } from '../context/ContentContext';
import { useSettings } from '../context/SettingsContext';
import { prefersReducedMotion } from '../utils/aosConfig';
import { socialLabel } from '../utils/socialLabel';
import { isHashLink, safeHref } from '../utils/safeUrl';

type FooterVariant = 'minimal' | 'multi-column' | 'large-cta';

const Footer: React.FC = () => {
  const content = useContent() as any;
  const { getUiSetting, getFeatureEnabled } = useSettings() as any;
  const { brand, tagline, navLinks = [], socials = [], copyright } = content.footer || {};
  const variant: FooterVariant = getUiSetting('branding', 'footer.variant', 'minimal') as FooterVariant;

  const visibleNavLinks = navLinks.filter((link: any) => {
    if (link.href === '#blog') return getFeatureEnabled('feature.blog.enabled', true);
    if (link.href === '#portfolio') return getFeatureEnabled('feature.portfolio.enabled', true);
    return true;
  });

  // A CMS page (`/:slug`) need not have the section a link names: from there it leads to the home page's.
  const onHome = window.location.pathname === '/';
  const hrefOf = (href: string) => (!onHome && isHashLink(href) ? `/${href}` : href);

  const scrollTo = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!onHome || !isHashLink(href)) return; // https:, mailto:, /seite ...: the browser follows the link itself
    e.preventDefault();
    document.querySelector(href)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const socialLinks = (
    <div className="social-links">
      {socials.map((s: any, i: number) => {
        const { label, kind } = socialLabel(s);
        // brand names are language-neutral (no lang); "Social Media" is English
        const linkLang = kind === 'generic' ? 'en' : undefined;
        return (
          <a key={i} href={safeHref(s.href)} className="social-link" aria-label={label} lang={linkLang}>
            <i className={s.icon} aria-hidden="true"></i>
          </a>
        );
      })}
    </div>
  );

  if (variant === 'multi-column') {
    return (
      <footer data-footer-variant={variant}>
        <div className="container">
          <div className="footer-columns">
            <div className="footer-col footer-col-brand">
              <h3>{brand}</h3>
              <p>{tagline}</p>
            </div>

            <nav className="footer-col footer-col-nav" aria-label="Footer-Navigation">
              <h4 lang="de">Navigation</h4>
              {visibleNavLinks.map((link: any, i: number) => (
                <a key={i} href={safeHref(hrefOf(link.href))} onClick={(e) => scrollTo(e, link.href)}>
                  {link.label}
                </a>
              ))}
            </nav>

            <div className="footer-col footer-col-social">
              <h4 lang="en">Social Media</h4>
              {socialLinks}
            </div>
          </div>

          <div className="footer-bottom">
            <p>{copyright}</p>
          </div>
        </div>
      </footer>
    );
  }

  if (variant === 'large-cta') {
    // Reuses the footer's own existing "Kontakt" nav link - no new content field needed.
    // shortcut: if no visible #contact link exists (removed from content, or its feature
    // flag disabled), the banner is silently omitted and only the bottom bar renders - no
    // fallback CTA. Upgrade if an admin needs large-cta without a #contact link.
    const ctaLink = visibleNavLinks.find((link: any) => link.href === '#contact');
    return (
      <footer data-footer-variant={variant}>
        <div className="container">
          {ctaLink && (
            <div className="footer-cta-banner">
              <h3>{tagline}</h3>
              <a
                href={safeHref(hrefOf(ctaLink.href))}
                className="btn btn-primary"
                onClick={(e) => scrollTo(e, ctaLink.href)}
              >
                {ctaLink.label}
              </a>
            </div>
          )}
          <div className="footer-bottom footer-cta-bottom">
            <span className="footer-cta-brand">{brand}</span>
            {socialLinks}
            <p>{copyright}</p>
          </div>
        </div>
      </footer>
    );
  }

  // 'minimal' (default) - this is the footer's original, pre-existing layout; kept
  // byte-for-byte so existing installations see no visual change from adding this setting.
  return (
    <footer data-footer-variant={variant}>
      <div className="container">
        <div className="footer-content">
          <div className="footer-brand">
            <h3>{brand}</h3>
            <p>{tagline}</p>
            {socialLinks}
          </div>

          <nav className="footer-nav" aria-label="Footer-Navigation">
            {visibleNavLinks.map((link: any, i: number) => (
              <a key={i} href={safeHref(hrefOf(link.href))} onClick={(e) => scrollTo(e, link.href)}>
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
