import {
  normalizeHex,
  mixHex,
  luminance,
  contrastRatio,
  isDark,
  adjustForContrast,
  adjustForContrastAgainstAll,
  classifySource,
  resolveCtaFill,
  resolvePalette,
  deriveTextMuted,
  deriveBorder,
  MIN_CONTRAST_TEXT,
  MIN_CONTRAST_UI,
  FONT_DEFAULTS,
} from './themePalette';
import { TOP_THEME_TEMPLATES } from '../config/themeTemplates';

function hexStopsOf(cssValue) {
  return cssValue.match(/#[0-9a-fA-F]{6}/g) || [cssValue];
}

describe('hex/color primitives', () => {
  test('normalizeHex accepts #rrggbb, rrggbb and 3-digit shorthand', () => {
    expect(normalizeHex('#ABCDEF', '#000000')).toBe('#abcdef');
    expect(normalizeHex('abcdef', '#000000')).toBe('#abcdef');
    expect(normalizeHex('#abc', '#000000')).toBe('#aabbcc');
  });

  test('normalizeHex falls back on empty, missing or malformed input', () => {
    expect(normalizeHex('', '#112233')).toBe('#112233');
    expect(normalizeHex(undefined, '#112233')).toBe('#112233');
    expect(normalizeHex('not-a-color', '#112233')).toBe('#112233');
    expect(normalizeHex('#12', '#112233')).toBe('#112233');
  });

  test('luminance: white is 1, black is 0', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
    expect(luminance('#000000')).toBeCloseTo(0, 5);
  });

  test('contrastRatio: black vs white is 21:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
  });

  test('mixHex(100%) returns A, mixHex(0%) returns B', () => {
    expect(mixHex('#112233', 100, '#ffffff')).toBe('#112233');
    expect(mixHex('#112233', 0, '#ffffff')).toBe('#ffffff');
  });

  test('isDark classifies by luminance threshold', () => {
    expect(isDark('#0d0d0d')).toBe(true);
    expect(isDark('#f5f5f5')).toBe(false);
  });
});

describe('adjustForContrast', () => {
  test('returns the color unchanged when it already passes', () => {
    expect(adjustForContrast('#000000', '#ffffff', 4.5, 'auto')).toBe('#000000');
  });

  test('lightens a color that already sits lighter than a dark target (auto)', () => {
    const result = adjustForContrast('#4a00e0', '#0d0d0d', 4.5, 'auto');
    expect(contrastRatio(result, '#0d0d0d')).toBeGreaterThanOrEqual(4.5);
    expect(luminance(result)).toBeGreaterThan(luminance('#4a00e0'));
  });

  test('darkens a color that already sits darker than a light target (auto)', () => {
    const result = adjustForContrast('#f5f5f5', '#ffffff', 4.5, 'auto');
    expect(contrastRatio(result, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(luminance(result)).toBeLessThan(luminance('#f5f5f5'));
  });

  test('never regresses: result contrast is always >= the unadjusted contrast', () => {
    const before = contrastRatio('#00d4ff', '#0a2540');
    const after = adjustForContrast('#00d4ff', '#0a2540', 4.5, 'auto');
    expect(contrastRatio(after, '#0a2540')).toBeGreaterThanOrEqual(before);
  });

  test('crosses over to darken when the input is already pure white (lightening further is a no-op)', () => {
    const result = adjustForContrast('#ffffff', '#fde68a', MIN_CONTRAST_TEXT, 'auto');
    expect(contrastRatio(result, '#fde68a')).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
  });

  test('crosses over to lighten when the input is already pure black (darkening further is a no-op)', () => {
    const result = adjustForContrast('#000000', '#1e293b', MIN_CONTRAST_TEXT, 'auto');
    expect(contrastRatio(result, '#1e293b')).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
  });
});

describe('adjustForContrastAgainstAll', () => {
  test('satisfies every target simultaneously', () => {
    const result = adjustForContrastAgainstAll(['#ffffff', '#f0f0f0'], '#e0e0e0', MIN_CONTRAST_UI, 'auto');
    expect(contrastRatio(result, '#ffffff')).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
    expect(contrastRatio(result, '#f0f0f0')).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
  });
});

describe('classifySource', () => {
  test('classifies a light-background source as light', () => {
    expect(classifySource({ 'branding.backgroundColor': '#F8FAFC' })).toBe('light');
  });

  test('classifies an already-dark-background source as dark (e.g. unmigrated Neon Energy)', () => {
    expect(classifySource({ 'branding.backgroundColor': '#0D0D0D' })).toBe('dark');
  });
});

describe('resolveCtaFill', () => {
  test('keeps a 2-stop gradient when a shared text color passes everywhere', () => {
    const result = resolveCtaFill({ primary: '#6366f1', secondary: '#8b5cf6', accent: '#ec4899' }, 'minimal', '#f8fafc');
    const stops = hexStopsOf(result.ctaBackground);
    stops.forEach((s) => expect(contrastRatio(result.ctaText, s)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT));
  });

  test('validates every sampled in-between point of the actual rendered gradient, not just its stops', () => {
    const cases = [
      { primary: '#0a2540', secondary: '#00d4ff', accent: '#ff007f', style: 'vibrant' },
      { primary: '#4a00e0', secondary: '#8b00ff', accent: '#ff007f', style: 'vibrant' },
      { primary: '#0a0a0a', secondary: '#f5f5f5', accent: '#808080', style: 'minimal' },
    ];
    cases.forEach(({ style, ...brand }) => {
      const result = resolveCtaFill(brand, style, '#ffffff');
      const stops = hexStopsOf(result.ctaBackground);
      for (let i = 0; i < stops.length - 1; i++) {
        for (let s = 0; s <= 20; s++) {
          const mid = mixHex(stops[i + 1], (s / 20) * 100, stops[i]);
          expect(contrastRatio(result.ctaText, mid)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT - 0.02);
        }
      }
    });
  });

  test('falls back to a solid fill when no shared text color exists across a 2-stop span', () => {
    // one stop needs white text, the other needs black text, and the span is too wide to narrow
    const result = resolveCtaFill({ primary: '#0a0a0a', secondary: '#f5f5f5', accent: '#0a0a0a' }, 'minimal', '#ffffff');
    const stops = hexStopsOf(result.ctaBackground);
    expect(stops.length).toBe(1);
    expect(contrastRatio(result.ctaText, result.ctaBackground)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
  });
});

describe('resolvePalette — safe fallback', () => {
  test('does not throw and returns valid hex/gradient values on empty input', () => {
    expect(() => resolvePalette({})).not.toThrow();
    const palette = resolvePalette({});
    expect(palette.light.background).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette.dark.background).toMatch(/^#[0-9a-f]{6}$/);
  });

  test('does not throw on malformed hex values', () => {
    const values = {
      'branding.backgroundColor': 'not-a-color',
      'branding.primaryColor': '#zzzzzz',
      'branding.textColor': '',
    };
    expect(() => resolvePalette(values)).not.toThrow();
  });
});

describe('resolvePalette — dark background is brand-toned, not just derived from textColor', () => {
  test('every built-in preset gets a distinct dark background', () => {
    // Regression guard: several presets share the exact same textColor (#0F172A) and have
    // no explicit backgroundColorDark override. The dark background must still come from
    // each preset's own primary brand color, not collapse into one shared generic navy.
    const backgrounds = TOP_THEME_TEMPLATES.map((preset) => resolvePalette(preset.values).dark.background);
    expect(new Set(backgrounds).size).toBe(TOP_THEME_TEMPLATES.length);
  });

  test('two presets sharing the same light textColor but a different primary diverge in dark mode', () => {
    const shared = { 'branding.backgroundColor': '#F8FAFC', 'branding.surfaceColor': '#FFFFFF', 'branding.textColor': '#0F172A' };
    const indigo = resolvePalette({ ...shared, 'branding.primaryColor': '#6366F1' });
    const teal = resolvePalette({ ...shared, 'branding.primaryColor': '#0D99D8' });
    expect(indigo.dark.background).not.toBe(teal.dark.background);
  });
});

describe('resolvePalette — override values are validated, not passed through raw', () => {
  test('a valid hex override (even without a leading #) is accepted and normalized', () => {
    const withHash = resolvePalette({ 'branding.backgroundColorDark': '#123456' });
    expect(withHash.dark.background).toBe('#123456');
    const withoutHash = resolvePalette({ 'branding.backgroundColorDark': '0d99d8' });
    expect(withoutHash.dark.background).toBe('#0d99d8');
  });

  test('an invalid override falls back to the computed value instead of being used verbatim', () => {
    const withInvalid = resolvePalette({ 'branding.backgroundColorDark': 'not-a-color' });
    expect(withInvalid.dark.background).toMatch(/^#[0-9a-f]{6}$/);
    expect(withInvalid.dark.background).not.toBe('not-a-color');
  });
});

describe('FONT_DEFAULTS', () => {
  test('covers exactly the font keys a preset switch can leave unset', () => {
    expect(Object.keys(FONT_DEFAULTS).sort()).toEqual(
      ['branding.fontFamily', 'branding.fontHeading', 'branding.fontSizeBase'].sort()
    );
  });
});

describe.each(TOP_THEME_TEMPLATES)('preset: $id', (preset) => {
  const palette = resolvePalette(preset.values);

  test('footer (always on the resolved dark background) passes at every opacity tier used', () => {
    const bg = palette.dark.background;
    expect(contrastRatio('#ffffff', bg)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
    expect(contrastRatio(mixHex('#ffffff', 60, bg), bg)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
    // 40%-opacity white is inherently a faint/tertiary tier (fine print, not body
    // text): mixing 40% white into ANY background tops out around 3.8:1 against
    // that same background, so it can never clear the 4.5:1 text minimum — hold
    // it to the UI minimum instead, which it clears with margin on every preset.
    expect(contrastRatio(mixHex('#ffffff', 40, bg), bg)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
  });

  describe.each(['light', 'dark'])('%s mode', (mode) => {
    test('text passes against background and surface', () => {
      const p = palette[mode];
      expect(contrastRatio(p.text, p.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
      expect(contrastRatio(p.text, p.surface)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
    });

    test('textMuted passes against background and surface', () => {
      const p = palette[mode];
      const muted = deriveTextMuted(mode, p.text, p.background);
      expect(contrastRatio(muted, p.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
      expect(contrastRatio(muted, p.surface)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
    });

    test('link passes against background', () => {
      const p = palette[mode];
      expect(contrastRatio(p.link, p.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT);
    });

    test('focusRing passes against background and surface', () => {
      const p = palette[mode];
      expect(contrastRatio(p.focusRing, p.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
      expect(contrastRatio(p.focusRing, p.surface)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
    });

    test('ctaText passes against every stop of ctaBackground', () => {
      const p = palette[mode];
      const stops = hexStopsOf(p.ctaBackground);
      stops.forEach((s) => expect(contrastRatio(p.ctaText, s)).toBeGreaterThanOrEqual(MIN_CONTRAST_TEXT));
    });

    test('border (dark mode only; light is a fixed design-system gray) is distinguishable from its surroundings', () => {
      if (mode === 'light') return;
      const p = palette[mode];
      const border = deriveBorder(mode, p.background, p.text);
      expect(contrastRatio(border, p.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
    });

    test('decorative brand colors (gradient-clipped stat/icon text) read against background and surface', () => {
      const p = palette[mode];
      expect(contrastRatio(p.primary, p.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
      expect(contrastRatio(p.secondary, p.background)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
      expect(contrastRatio(p.primary, p.surface)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
      expect(contrastRatio(p.secondary, p.surface)).toBeGreaterThanOrEqual(MIN_CONTRAST_UI);
    });
  });
});
