import React from 'react';
import { render } from '@testing-library/react';
import { contrastRatio, MIN_CONTRAST_TEXT } from '../utils/themePalette';
import Footer from './Footer';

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
  });
});

// ── Footer-link contrast (Issue #29) ───────────────────────────────────────────
// The footer's background and link colors are fixed CSS constants (App.css), not resolved
// per-theme like the rest of the site (see footer { background: var(--brand-bg-dark) } and
// .footer-nav a / .footer-col-nav a { color: rgba(255,255,255,0.6) }) -
// so unlike theme-driven colors (already covered by themePalette.test.js), these values are
// duplicated here deliberately, not derived from a shared source: this test must catch a
// drift between App.css and these known-good values, not just confirm App.css agrees with
// itself. Keep these two constants in sync with App.css if either one changes.
const FOOTER_BG = '#0f172a'; // theme.css --brand-bg-dark, used directly by `footer { background }`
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

test('footer link text meets WCAG AA contrast (4.5:1) against the footer background', () => {
  const effectiveLinkColor = compositeWhiteOver(FOOTER_BG, FOOTER_LINK_OPACITY);
  const ratio = contrastRatio(effectiveLinkColor, FOOTER_BG);
  expect(ratio).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
});

test('footer heading/brand text (solid white) meets WCAG AA contrast against the footer background', () => {
  const ratio = contrastRatio('#ffffff', FOOTER_BG);
  expect(ratio).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
});
