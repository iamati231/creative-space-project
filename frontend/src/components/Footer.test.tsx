import React from 'react';
import { render, screen } from '@testing-library/react';
import { contrastRatio, MIN_CONTRAST_TEXT, resolvePalette } from '../utils/themePalette';
import { TOP_THEME_TEMPLATES } from '../config/themeTemplates';
import Footer from './Footer';
import Testimonials from './Testimonials';

const fs = require('fs');
const path = require('path');
const { listSelectors, parseRules } = require('../utils/cssRules');

const CONTENT = {
  footer: {
    brand: 'CreativeSpace',
    tagline: 'Kreativität trifft Innovation.',
    copyright: '© 2026 CreativeSpace',
    navLinks: [
      { label: 'Home', href: '#hero' },
      { label: 'Kontakt', href: '#contact' },
    ],
    socials: [{ icon: 'fab fa-facebook-f', href: '#' }],
  },
};

let mockVariant = 'multi-column';
jest.mock('../context/ContentContext', () => ({
  useContent: () => CONTENT,
}));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getUiSetting: (_category: string, key: string, fallback: string) =>
      key === 'footer.variant' ? mockVariant : fallback,
    getFeatureEnabled: (_key: string, fallback: boolean) => fallback,
  }),
}));

describe('Footer renders for every variant', () => {
  (['multi-column', 'minimal', 'large-cta'] as const).forEach((v) => {
    test(`${v} renders the brand, nav links and copyright without crashing`, () => {
      mockVariant = v;
      const { container } = render(<Footer />);
      expect(container.querySelector(`footer[data-footer-variant="${v}"]`)).not.toBeNull();
      expect(container.textContent).toContain(CONTENT.footer.brand);
      expect(container.textContent).toContain(CONTENT.footer.copyright);
      expect(container.textContent).toContain('Kontakt');
    });

    test(`${v} gives its icon-only social links an accessible name (axe link-name)`, () => {
      mockVariant = v;
      render(<Footer />);
      const link = screen.getByRole('link', { name: 'Facebook' });
      expect(link.querySelector('i')).toHaveAttribute('aria-hidden', 'true');
    });
  });
});

// ── Links to sections, from a page that is not the home page ──────────────────
// A CMS page (`/:slug`) need not have the section, so the link leads to the home page's (issue 131).
describe('Footer links to sections', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  test.each(['multi-column', 'minimal', 'large-cta'])('(%s) stay on the home page, and lead there from any other', (v) => {
    mockVariant = v;
    const contactHref = () => screen.getByRole('link', { name: 'Kontakt' }).getAttribute('href');

    const click = () => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      screen.getByRole('link', { name: 'Kontakt' }).dispatchEvent(event);
      return event;
    };

    const home = render(<Footer />);
    expect(contactHref()).toBe('#contact');
    // Here the footer scrolls itself.
    expect(click().defaultPrevented).toBe(true);
    home.unmount();

    window.history.replaceState(null, '', '/angebot');
    render(<Footer />);
    expect(contactHref()).toBe('/#contact');
    // Nothing takes the click away from the browser, which follows the link.
    expect(click().defaultPrevented).toBe(false);
  });
});

// ── The site footer's styles stay on the site footer ──────────────────────────
// A bare `footer {}` once painted the testimonial authors' <footer> as a navy block. This asks the DOM which elements each footer
// rule of App.css is for, so a reach through any other spelling (`section footer`, `blockquote footer`) fails too.
describe('footer rules of App.css', () => {
  const css: string = fs.readFileSync(path.join(__dirname, '..', 'App.css'), 'utf8');

  test('no rule reaches the <footer> of a testimonial except the testimonials’ own', () => {
    const { container } = render(
      <Testimonials variant="featured" content={{ items: [{ text: 'a', author: 'b' }, { text: 'c', author: 'd' }] }} />,
    );
    const footers = Array.from(container.querySelectorAll('footer'));
    expect(footers).toHaveLength(2); // the featured quote and a grid card
    const reaching = (listSelectors(css) as string[])
      .filter((selector) => selector.includes('footer') && !selector.includes('testimonial'))
      .filter((selector) => footers.some((footer) => footer.matches(selector)));
    expect(reaching).toEqual([]);
  });

  test.each(['multi-column', 'minimal', 'large-cta'])('the site footer (%s) keeps its dark paint and focus ring', (v) => {
    mockVariant = v;
    const footer = render(<Footer />).container.querySelector('footer') as HTMLElement;
    const paint = (parseRules(css) as Array<{ selector: string; body: string }>).filter(
      (rule) => rule.body.includes('var(--brand-bg-dark)') && rule.selector.includes('footer') && footer.matches(rule.selector),
    );
    expect(paint).toHaveLength(1);
    expect(paint[0].body).toContain('--focus-ring: var(--focus-ring-dark)');
  });
});

// ── Footer-link contrast (Issue #29) ───────────────────────────────────────────
// The footer's link/heading text colors are fixed CSS constants (App.css: .footer-nav a /
// .footer-col-nav a { color: rgba(255,255,255,0.6) }, headings solid white) - deliberately
// theme-independent, confirmed via grep. Its background is NOT: the site footer rule's
// var(--brand-bg-dark) is set per-theme by ThemeContext (applyPaletteVars -> resolvePalette(
// values).dark.background), so a preset with a lighter dark-mode background could leave this
// fixed-opacity text failing contrast even though a hardcoded single background always passed.
// Resolving each preset's real background via resolvePalette (the same function the live app
// calls), instead of a hand-copied hex duplicated from theme.css, means this can never drift
// out of sync with either side.
const FOOTER_LINK_OPACITY = 0.6; // rgba(255,255,255,0.6) on footer-nav/footer-col-nav a

/** rgba(255,255,255,alpha) composited over an opaque background, as hex - matches how a
 *  browser actually paints translucent text, so the contrast ratio reflects what a visitor
 *  really sees rather than the foreground color alone. */
function compositeWhiteOver(bgHex: string, alpha: number): string {
  const bg = parseInt(bgHex.slice(1), 16);
  const bgR = (bg >> 16) & 0xff;
  const bgG = (bg >> 8) & 0xff;
  const bgB = bg & 0xff;
  const mix = (channel: number) => Math.round(255 * alpha + channel * (1 - alpha));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(mix(bgR))}${toHex(mix(bgG))}${toHex(mix(bgB))}`;
}

describe.each(TOP_THEME_TEMPLATES)('footer background ($id preset)', (preset) => {
  const footerBg = resolvePalette(preset.values).dark.background;

  test('footer link text meets WCAG AA contrast (4.5:1) against the footer background', () => {
    const effectiveLinkColor = compositeWhiteOver(footerBg, FOOTER_LINK_OPACITY);
    const ratio = contrastRatio(effectiveLinkColor, footerBg);
    expect(ratio).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
  });

  test('footer heading/brand text (solid white) meets WCAG AA contrast against the footer background', () => {
    const ratio = contrastRatio('#ffffff', footerBg);
    expect(ratio).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
  });
});
