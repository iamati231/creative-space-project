/**
 * Single source of truth for resolving a branding settings map into fully-validated
 * light/dark color palettes. Used by ThemeContext (runtime), LivePreview (admin
 * preview) and ThemePresetPicker (preset cards) so all three always agree.
 */

export type SettingsValues = Record<string, string | undefined>;

export type BrandColors = {
  primary: string;
  secondary: string;
  accent: string;
};

export type ColorRole = {
  background: string;
  surface: string;
  text: string;
  link: string;
  /** Hex, or a CSS `linear-gradient(...)` string for 'minimal'/'vibrant' styles. */
  ctaBackground: string;
  ctaText: string;
  focusRing: string;
  border: string;
};

export type ModePalette = BrandColors & ColorRole;

export type ResolvedPalette = {
  light: ModePalette;
  dark: ModePalette;
};

export const MIN_CONTRAST_TEXT = 4.5;
export const MIN_CONTRAST_UI = 3;

/**
 * Every optional override key resolvePalette reads (see overrideOrNull calls below).
 * Always seeded as "" (never a computed default — see SettingsSeeder). A preset switch
 * must reset all of these to "" before applying the new preset's own values, or a
 * leftover override from the previous preset silently carries over.
 */
export const THEME_OVERRIDE_KEYS = [
  'branding.backgroundColorDark', 'branding.surfaceColorDark', 'branding.textColorDark',
  'branding.primaryColorDark', 'branding.secondaryColorDark', 'branding.accentColorDark',
  'branding.linkColor', 'branding.linkColorDark',
  'branding.ctaBackgroundColor', 'branding.ctaBackgroundColorDark',
  'branding.ctaTextColor', 'branding.ctaTextColorDark',
  'branding.focusRingColor', 'branding.focusRingColorDark',
];

/**
 * Font keys aren't color overrides - there's no resolvePalette fallback for them, so
 * resetting to "" (like THEME_OVERRIDE_KEYS) would be silently skipped by the falsy-guarded
 * CSS var writers in ThemeContext/LivePreview and leave the previous preset's font stuck. A
 * preset that doesn't set its own fonts falls back to these instead (same values seeded in
 * SettingsSeeder.seedBranding()).
 */
export const FONT_DEFAULTS: Record<string, string> = {
  'branding.fontFamily': 'Inter, system-ui, sans-serif',
  'branding.fontHeading': 'Inter, system-ui, sans-serif',
  'branding.fontSizeBase': '16px',
};
const GRADIENT_ANGLE = 135;
const GRADIENT_SAMPLES_PER_SEGMENT = 20;

const WHITE = '#ffffff';
const BLACK = '#000000';

const FALLBACK = {
  background: '#f8fafc',
  surface: '#ffffff',
  text: '#0f172a',
  primary: '#6366f1',
  secondary: '#8b5cf6',
  accent: '#ec4899',
};

// ── Hex / color math ────────────────────────────────────────────────────────

export function normalizeHex(value: string | undefined | null, fallback: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  let hex = raw.startsWith('#') ? raw.slice(1) : raw;
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return `#${hex.toLowerCase()}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex, '#000000').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex(rgb: { r: number; g: number; b: number }): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[rgb.r, rgb.g, rgb.b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Mirrors CSS `color-mix(in srgb, a percentA%, b)`: linear per-channel mix, gamma-encoded. */
export function mixHex(hexA: string, percentA: number, hexB: string): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(100, percentA)) / 100;
  return rgbToHex({
    r: a.r * t + b.r * (1 - t),
    g: a.g * t + b.g * (1 - t),
    b: a.b * t + b.b * (1 - t),
  });
}

function toLinearChannel(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * toLinearChannel(r) + 0.7152 * toLinearChannel(g) + 0.0722 * toLinearChannel(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = luminance(hexA);
  const l2 = luminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function isDark(hex: string): boolean {
  return luminance(hex) < 0.5;
}

function stepwiseAdjust(hex: string, targets: string[], minRatio: number, dir: 'lighten' | 'darken'): string {
  const target = dir === 'lighten' ? WHITE : BLACK;
  const passes = (c: string) => targets.every((t) => contrastRatio(c, t) >= minRatio);
  if (passes(hex)) return hex;
  const STEPS = 40;
  let best = hex;
  for (let step = 1; step <= STEPS; step++) {
    const candidate = mixHex(hex, 100 - (step / STEPS) * 100, target);
    best = candidate;
    if (passes(candidate)) return candidate;
  }
  return best; // extreme reached; best-effort, never worse than the extreme
}

/**
 * Mixes `hex` toward white or black until it reaches `minRatio` contrast against
 * `againstHex`. 'auto' pushes away from whichever side of `againstHex` the color
 * already sits on, so contrast only ever increases (never crosses through a dip).
 */
export function adjustForContrast(
  hex: string,
  againstHex: string,
  minRatio: number,
  direction: 'lighten' | 'darken' | 'auto' = 'auto'
): string {
  return adjustForContrastAgainstAll([againstHex], hex, minRatio, direction);
}

/** Like adjustForContrast, but must satisfy every color in `againstHexList` simultaneously. */
export function adjustForContrastAgainstAll(
  againstHexList: string[],
  hex: string,
  minRatio: number,
  direction: 'lighten' | 'darken' | 'auto' = 'auto'
): string {
  const normalized = normalizeHex(hex, '#000000');
  const targets = againstHexList.map((h) => normalizeHex(h, '#ffffff'));
  let dir: 'lighten' | 'darken' =
    direction === 'auto' ? (luminance(normalized) >= luminance(targets[0]) ? 'lighten' : 'darken') : direction;
  // 'auto' picks a direction by comparing luminance, but if the input is already at that
  // direction's extreme (pure white/black), pushing further is a no-op - cross over to the
  // other direction instead so contrast can still improve.
  if (direction === 'auto') {
    if (dir === 'lighten' && normalized === WHITE) dir = 'darken';
    else if (dir === 'darken' && normalized === BLACK) dir = 'lighten';
  }
  return stepwiseAdjust(normalized, targets, minRatio, dir);
}

export function classifySource(values: SettingsValues): 'light' | 'dark' {
  return isDark(normalizeHex(values['branding.backgroundColor'], FALLBACK.background)) ? 'dark' : 'light';
}

export function resolveThemeStyle(values: SettingsValues): string {
  const explicit = String(values['branding.theme.style'] || '').toLowerCase().trim();
  const activePreset = String(values['branding.theme.active'] || '').toLowerCase().trim();
  const candidate = explicit || activePreset;
  if (candidate.includes('minimal') || candidate.includes('clean')) return 'minimal';
  if (candidate.includes('editorial')) return 'editorial';
  if (candidate.includes('classic')) return 'minimal';
  if (candidate.includes('vibrant') || candidate.includes('neon') || candidate.includes('bold')) return 'vibrant';
  return 'default';
}

// ── Gradient-aware CTA fill ──────────────────────────────────────────────────

// Matches theme.css: only 'vibrant' ever had its own (3-stop) .btn-primary override;
// 'minimal', 'editorial' and legacy presets with no explicit style all shared the base
// 2-stop gradient, so that stays the default for everything but 'vibrant'.
const CTA_STOPS_BY_STYLE: Record<string, (keyof BrandColors)[]> = {
  vibrant: ['primary', 'secondary', 'accent'],
};
const DEFAULT_CTA_STOPS: (keyof BrandColors)[] = ['primary', 'secondary'];

function sampleSegment(hexA: string, hexB: string, samples: number): string[] {
  const points: string[] = [];
  for (let i = 0; i <= samples; i++) points.push(mixHex(hexB, (i / samples) * 100, hexA));
  return points;
}

function allSamplePoints(stops: string[]): string[] {
  if (stops.length <= 1) return stops;
  const points: string[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const segment = sampleSegment(stops[i], stops[i + 1], GRADIENT_SAMPLES_PER_SEGMENT);
    points.push(...(i === 0 ? segment : segment.slice(1)));
  }
  return points;
}

function textPassesEverywhere(text: string, stops: string[]): boolean {
  return allSamplePoints(stops).every((p) => contrastRatio(text, p) >= MIN_CONTRAST_TEXT);
}

function meanHexOf(stops: string[]): string {
  const sum = stops.reduce(
    (acc, s) => {
      const rgb = hexToRgb(s);
      return { r: acc.r + rgb.r / stops.length, g: acc.g + rgb.g / stops.length, b: acc.b + rgb.b / stops.length };
    },
    { r: 0, g: 0, b: 0 }
  );
  return rgbToHex(sum);
}

function cssFill(stops: string[]): string {
  return stops.length === 1 ? stops[0] : `linear-gradient(${GRADIENT_ANGLE}deg, ${stops.join(', ')})`;
}

/**
 * Resolves a CTA button's fill for the given theme style: finds one text color that
 * reads clearly across every gradient stop AND every sampled in-between point.
 * Escalation: (1) try white/black text as-is, (2) narrow the stops toward their
 * mean, (3) collapse to the single most-readable stop as a solid fill, (4) as a
 * last resort, push that solid fill itself further from the chosen text color.
 */
export function resolveCtaFill(
  brand: BrandColors,
  style: string,
  background: string
): { ctaBackground: string; ctaText: string } {
  const stopKeys = CTA_STOPS_BY_STYLE[style] || DEFAULT_CTA_STOPS;
  const stops = stopKeys.map((k) => normalizeHex(brand[k], background));

  const candidateFor = (s: string[]): string | null =>
    textPassesEverywhere(WHITE, s) ? WHITE : textPassesEverywhere(BLACK, s) ? BLACK : null;

  let text = candidateFor(stops);
  if (text) return { ctaBackground: cssFill(stops), ctaText: text };

  if (stops.length > 1) {
    const mean = meanHexOf(stops);
    for (let step = 1; step <= 10; step++) {
      const narrowed = stops.map((s) => mixHex(s, 100 - step * 5, mean));
      text = candidateFor(narrowed);
      if (text) return { ctaBackground: cssFill(narrowed), ctaText: text };
    }
  }

  let bestStop = stops[0];
  let bestRatio = -1;
  for (const s of stops) {
    const ratio = Math.max(contrastRatio(WHITE, s), contrastRatio(BLACK, s));
    if (ratio > bestRatio) {
      bestRatio = ratio;
      bestStop = s;
    }
  }
  const solidText = contrastRatio(WHITE, bestStop) >= contrastRatio(BLACK, bestStop) ? WHITE : BLACK;
  const finalBg =
    contrastRatio(solidText, bestStop) >= MIN_CONTRAST_TEXT
      ? bestStop
      : adjustForContrast(bestStop, solidText, MIN_CONTRAST_TEXT, isDark(solidText) ? 'lighten' : 'darken');
  return { ctaBackground: finalBg, ctaText: solidText };
}

// ── textMuted / border mirrors (theme.css color-mix formulas, for test parity) ──

export function deriveTextMuted(mode: 'light' | 'dark', text: string, background: string): string {
  return mode === 'light' ? mixHex(text, 70, '#94a3b8') : mixHex(text, 60, background);
}

/**
 * Validated against BOTH background and surface (a fixed light-mode gray or a
 * background-only dark-mode mix previously passed bg but not surface - see Issue
 * #22 review point #8). Seeded from a background/text mix so the border stays on
 * the preset's own hue instead of a generic gray, then adjusted until it clears
 * MIN_CONTRAST_UI against both surfaces.
 */
export function deriveBorder(mode: 'light' | 'dark', background: string, surface: string, text: string): string {
  const seed = mode === 'light' ? mixHex(background, 72, text) : mixHex(background, 60, text);
  return adjustForContrastAgainstAll([background, surface], seed, MIN_CONTRAST_UI, 'auto');
}

// ── Full palette resolution ──────────────────────────────────────────────────

function overrideOrNull(values: SettingsValues, key: string): string | null {
  const v = values[key];
  const trimmed = v && v.trim();
  if (!trimmed) return null;
  // Validate like every other color in this file (normalizeHex) instead of passing raw,
  // unchecked admin input straight into a CSS custom property.
  return normalizeHex(trimmed, '') || null;
}

export function resolvePalette(values: SettingsValues): ResolvedPalette {
  const style = resolveThemeStyle(values);

  const rawBg = normalizeHex(values['branding.backgroundColor'], FALLBACK.background);
  const rawSurface = normalizeHex(values['branding.surfaceColor'], FALLBACK.surface);
  const rawText = normalizeHex(values['branding.textColor'], FALLBACK.text);
  const rawPrimary = normalizeHex(values['branding.primaryColor'], FALLBACK.primary);
  const rawSecondary = normalizeHex(values['branding.secondaryColor'], FALLBACK.secondary);
  const rawAccent = normalizeHex(values['branding.accentColor'], FALLBACK.accent);

  const sourceIsDark = isDark(rawBg);

  // ── background / surface / text ───────────────────────────────────────────
  let light: { background: string; surface: string; text: string };
  let dark: { background: string; surface: string; text: string };

  if (!sourceIsDark) {
    // Normal case: stored fields are the light mode. Derive dark via swap + validate.
    light = { background: rawBg, surface: rawSurface, text: adjustForContrast(rawText, rawBg, MIN_CONTRAST_TEXT, 'auto') };
    // Seed from the preset's own primary brand color, not just rawText: several presets
    // share the same generic dark text (#0F172A), which previously made their derived dark
    // backgrounds collide into one indistinguishable navy regardless of the preset's actual
    // brand hue (e.g. Classic Indigo and Ocean Breeze rendered an identical dark footer).
    const brandTintedSeed = mixHex(rawPrimary, 55, rawText);
    // The textMuted/border CSS mirrors below are fixed 60/40 color-mixes (theme.css can't
    // self-correct at runtime), so the seed needs real headroom, not just the bare 4.5:1
    // dark.text needs against it — 12:1 against white keeps that margin on every preset.
    const darkBgSeed = adjustForContrast(brandTintedSeed, WHITE, 12, 'darken');
    const darkText = adjustForContrast(rawBg, darkBgSeed, MIN_CONTRAST_TEXT, 'auto');
    // A small lift (mostly seed, a hint of the preset's own surface tint) — 82/18
    // produced a ~6x luminance jump vs. a true-dark seed, which left textMuted/
    // decorative checks failing against the resulting (too-light) surface.
    const darkSurface = mixHex(darkBgSeed, 95, rawSurface);
    dark = { background: darkBgSeed, surface: darkSurface, text: darkText };
  } else {
    // Source is already dark-oriented (e.g. an unmigrated Neon-Energy-style custom
    // palette): keep it as the dark variant instead of blindly swapping, and
    // synthesize a light variant from the same swap-seed idea, then validate.
    dark = { background: rawBg, surface: rawSurface, text: adjustForContrast(rawText, rawBg, MIN_CONTRAST_TEXT, 'auto') };
    const lightBgSeed = isDark(rawText) ? adjustForContrast(rawText, BLACK, MIN_CONTRAST_TEXT, 'lighten') : rawText;
    const lightText = adjustForContrast(rawBg, lightBgSeed, MIN_CONTRAST_TEXT, 'auto');
    const lightSurface = mixHex(lightBgSeed, 50, WHITE);
    light = { background: lightBgSeed, surface: lightSurface, text: lightText };
  }

  dark.background = overrideOrNull(values, 'branding.backgroundColorDark') ?? dark.background;
  dark.surface = overrideOrNull(values, 'branding.surfaceColorDark') ?? dark.surface;
  dark.text = overrideOrNull(values, 'branding.textColorDark') ?? dark.text;

  // ── primary / secondary / accent — decorative, independently used elsewhere ─
  const lightBrand: BrandColors = { primary: rawPrimary, secondary: rawSecondary, accent: rawAccent };
  const darkBrand: BrandColors = {
    primary: overrideOrNull(values, 'branding.primaryColorDark') ?? adjustForContrast(rawPrimary, dark.background, MIN_CONTRAST_TEXT, 'auto'),
    secondary: overrideOrNull(values, 'branding.secondaryColorDark') ?? adjustForContrast(rawSecondary, dark.background, MIN_CONTRAST_TEXT, 'auto'),
    accent: overrideOrNull(values, 'branding.accentColorDark') ?? adjustForContrast(rawAccent, dark.background, MIN_CONTRAST_TEXT, 'auto'),
  };

  // ── link — defaults to primary, validated against BOTH background and surface ──
  const lightLink = overrideOrNull(values, 'branding.linkColor') ?? adjustForContrastAgainstAll([light.background, light.surface], lightBrand.primary, MIN_CONTRAST_TEXT, 'auto');
  const darkLink = overrideOrNull(values, 'branding.linkColorDark') ?? adjustForContrastAgainstAll([dark.background, dark.surface], darkBrand.primary, MIN_CONTRAST_TEXT, 'auto');

  // ── CTA fill — gradient-aware, validated across every sampled point ─────────
  const lightCtaOverrideBg = overrideOrNull(values, 'branding.ctaBackgroundColor');
  const lightCtaAuto = resolveCtaFill(lightBrand, style, light.background);
  const lightCta = {
    ctaBackground: lightCtaOverrideBg ?? lightCtaAuto.ctaBackground,
    ctaText:
      overrideOrNull(values, 'branding.ctaTextColor') ??
      (lightCtaOverrideBg ? adjustForContrast(lightCtaAuto.ctaText, lightCtaOverrideBg, MIN_CONTRAST_TEXT, 'auto') : lightCtaAuto.ctaText),
  };
  const darkCtaOverrideBg = overrideOrNull(values, 'branding.ctaBackgroundColorDark');
  const darkCtaAuto = resolveCtaFill(darkBrand, style, dark.background);
  const darkCta = {
    ctaBackground: darkCtaOverrideBg ?? darkCtaAuto.ctaBackground,
    ctaText:
      overrideOrNull(values, 'branding.ctaTextColorDark') ??
      (darkCtaOverrideBg ? adjustForContrast(darkCtaAuto.ctaText, darkCtaOverrideBg, MIN_CONTRAST_TEXT, 'auto') : darkCtaAuto.ctaText),
  };

  // ── focus ring — validated against both background and surface ─────────────
  const lightFocusRing =
    overrideOrNull(values, 'branding.focusRingColor') ??
    adjustForContrastAgainstAll([light.background, light.surface], lightBrand.primary, MIN_CONTRAST_UI, 'auto');
  const darkFocusRing =
    overrideOrNull(values, 'branding.focusRingColorDark') ??
    adjustForContrastAgainstAll([dark.background, dark.surface], darkBrand.primary, MIN_CONTRAST_UI, 'auto');

  const lightBorder = deriveBorder('light', light.background, light.surface, light.text);
  const darkBorder = deriveBorder('dark', dark.background, dark.surface, dark.text);

  return {
    light: { ...light, ...lightBrand, link: lightLink, ...lightCta, focusRing: lightFocusRing, border: lightBorder },
    dark: { ...dark, ...darkBrand, link: darkLink, ...darkCta, focusRing: darkFocusRing, border: darkBorder },
  };
}

/** `branding.aboutSpacing`/servicesSpacing/etc. are seeded with the literal placeholder
 *  "100px" (same as the CSS default) when never customized - treat that as "no override,
 *  keep tracking --section-spacing" instead of pinning the section to 100px forever,
 *  which would silently stop following layoutVariant changes. Shared by the runtime and
 *  Live Preview so both resolve a not-yet-customized section spacing identically. */
export function normalizeSectionSpacing(value: string | undefined): string {
  const normalized = String(value || '').trim();
  if (!normalized || normalized === '100px') return 'var(--section-spacing)';
  return normalized;
}

const GOOGLE_FONTS = [
  'Inter', 'Poppins', 'Montserrat', 'Roboto', 'Open Sans', 'Lato', 'Nunito', 'Playfair Display',
  'Merriweather', 'Source Sans 3', 'Rubik', 'DM Sans', 'Work Sans', 'Raleway', 'Fira Sans', 'Oswald',
];

/** Injects a Google Fonts `<link>` into the given document (defaults to the real `document`,
 *  pass `iframe.contentDocument` for Live Preview) so a not-yet-saved font pick actually
 *  renders instead of silently falling back to the browser default (Issue #22 review point
 *  #12) - each target document tracks its own already-loaded fonts independently. */
export function ensureGoogleFontLoaded(fontStack: string | undefined, targetDoc: Document | null = typeof document !== 'undefined' ? document : null): void {
  if (!fontStack || !targetDoc) return;
  const firstFont = fontStack.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '');
  if (!firstFont || !GOOGLE_FONTS.includes(firstFont)) return;

  const id = `google-font-${firstFont.toLowerCase().replace(/\s+/g, '-')}`;
  if (targetDoc.getElementById(id)) return;

  const link = targetDoc.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(firstFont).replace(/%20/g, '+')}:wght@300;400;500;600;700&display=swap`;
  targetDoc.head.appendChild(link);
}

export function applyPaletteVars(setVar: (name: string, value: string) => void, palette: ResolvedPalette): void {
  (['light', 'dark'] as const).forEach((mode) => {
    const p = palette[mode];
    setVar(`--brand-bg-${mode}`, p.background);
    setVar(`--brand-surface-${mode}`, p.surface);
    setVar(`--brand-text-${mode}`, p.text);
    setVar(`--primary-color-${mode}`, p.primary);
    setVar(`--secondary-color-${mode}`, p.secondary);
    setVar(`--accent-color-${mode}`, p.accent);
    setVar(`--link-color-${mode}`, p.link);
    setVar(`--cta-background-${mode}`, p.ctaBackground);
    setVar(`--cta-text-${mode}`, p.ctaText);
    setVar(`--focus-ring-${mode}`, p.focusRing);
    setVar(`--border-${mode}`, p.border);
  });
}
