const fs = require('fs');
const path = require('path');
const { findRuleBody } = require('./utils/cssRules');

const css = fs.readFileSync(path.join(__dirname, 'App.css'), 'utf8');
const ruleBody = (selector) => findRuleBody(css, selector);

describe('.btn primary/secondary interactive states', () => {
  it('defines hover, active and disabled states for .btn-primary', () => {
    expect(css).toMatch(/\.btn-primary:hover[^{]*\{[^}]+\}/);
    expect(css).toMatch(/\.btn-primary:active[^{]*\{[^}]+\}/);
    expect(css).toMatch(/\.btn:disabled[^{]*\{[^}]+\}/);
  });

  it('defines hover, active and disabled states for .btn-secondary', () => {
    expect(css).toMatch(/\.btn-secondary:hover[^{]*\{[^}]+\}/);
    expect(css).toMatch(/\.btn-secondary:active[^{]*\{[^}]+\}/);
  });

  it('.btn has a minimum touch-target height of 44px', () => {
    const body = ruleBody('.btn');
    expect(body).toMatch(/min-height:\s*44px/);
  });
});

describe('touch target sizes (literal CSS values, jsdom cannot compute real layout)', () => {
  it('.social-link is at least 44x44px', () => {
    const body = ruleBody('.social-link');
    expect(body).toMatch(/width:\s*44px/);
    expect(body).toMatch(/height:\s*44px/);
  });

  it('.file-remove is at least 44x44px', () => {
    const body = ruleBody('.file-remove');
    expect(body).toMatch(/width:\s*44px/);
    expect(body).toMatch(/height:\s*44px/);
  });

  it('.mobile-menu-btn has a minimum 44x44px touch target', () => {
    const body = ruleBody('.mobile-menu-btn');
    expect(body).toMatch(/min-width:\s*44px/);
    expect(body).toMatch(/min-height:\s*44px/);
  });

  it('.form-group input/textarea padding + font-size yields >= 44px effective height', () => {
    // padding: var(--space-3) var(--space-4) => 0.75rem (12px) top/bottom
    // + ~24px line-height for 1rem font-size = ~48px total, comfortably >= 44px.
    const body = ruleBody('.form-group input, .form-group textarea');
    expect(body).toMatch(/padding:\s*var\(--space-3\)\s*var\(--space-4\)/);
    expect(body).toMatch(/font-size:\s*1rem/);
  });
});
