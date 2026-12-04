export type ThemeTemplate = {
  id: string;
  label: string;
  description: string;
  values: Record<string, string>;
};

// Note: branding.colorMode is intentionally never set here — color mode (light/dark/auto)
// is a separate, visitor/admin-controlled concern from theme/preset choice (see themePalette.ts).
//
// Exactly 5 built-in themes (Issue #22) — fixed order, not sorted. Each defines BOTH its light
// and its dark palette explicitly (background/surface/text/primary/secondary/accent *Dark
// keys), since these are deliberately designed per-theme, not auto-derived — resolvePalette()
// only auto-derives a dark variant when a preset doesn't supply one. Legacy ids that used to
// exist here now only live in SettingsSeeder's migration (old id -> one of these 5).
export const TOP_THEME_TEMPLATES: ThemeTemplate[] = [
  {
    id: 'classic',
    label: 'Classic Indigo',
    description: 'Indigo, Violett und dezentes Pink – modern und klar für SaaS & Business.',
    values: {
      'branding.primaryColor':       '#4338CA',
      'branding.secondaryColor':     '#7C3AED',
      'branding.accentColor':        '#DB2777',
      'branding.backgroundColor':    '#F8FAFC',
      'branding.surfaceColor':       '#FFFFFF',
      'branding.textColor':          '#0F172A',
      'branding.primaryColorDark':   '#A5B4FC',
      'branding.secondaryColorDark': '#C4B5FD',
      'branding.accentColorDark':    '#F472B6',
      'branding.backgroundColorDark':'#111326',
      'branding.surfaceColorDark':   '#20233A',
      'branding.textColorDark':      '#F1F5F9',
      'branding.fontFamily':         'Inter, system-ui, sans-serif',
      'branding.fontHeading':        'Inter, system-ui, sans-serif',
      'branding.fontSizeBase':       '16px',
      'branding.theme.style':        'minimal',
      'branding.layoutVariant':      'comfortable',
      'branding.shadowStrength':     'medium',
      'branding.radiusBase':         '10px',
    },
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    description: 'Blau, Petrol und Cyan – frisch und technisch für IT, Technologie & Agenturen.',
    values: {
      'branding.primaryColor':       '#075985',
      'branding.secondaryColor':     '#0F766E',
      'branding.accentColor':        '#0891B2',
      'branding.backgroundColor':    '#F0F7FA',
      'branding.surfaceColor':       '#FFFFFF',
      'branding.textColor':          '#102A43',
      'branding.primaryColorDark':   '#7DD3FC',
      'branding.secondaryColorDark': '#5EEAD4',
      'branding.accentColorDark':    '#22D3EE',
      'branding.backgroundColorDark':'#081C29',
      'branding.surfaceColorDark':   '#122D3C',
      'branding.textColorDark':      '#E0F2FE',
      'branding.fontFamily':         'DM Sans, sans-serif',
      'branding.fontHeading':        'Inter, sans-serif',
      'branding.fontSizeBase':       '16px',
      'branding.theme.style':        'default',
      'branding.layoutVariant':      'comfortable',
      'branding.shadowStrength':     'medium',
      'branding.radiusBase':         '12px',
    },
  },
  {
    id: 'minimal',
    label: 'Minimal Noir',
    description: 'Monochrom, Anthrazit und ein gezielter Rotakzent – für Premium-Portfolios & Architektur.',
    values: {
      'branding.primaryColor':       '#18181B',
      'branding.secondaryColor':     '#71717A',
      'branding.accentColor':        '#B91C1C',
      'branding.backgroundColor':    '#FAFAFA',
      'branding.surfaceColor':       '#FFFFFF',
      'branding.textColor':          '#18181B',
      'branding.primaryColorDark':   '#E4E4E7',
      'branding.secondaryColorDark': '#A1A1AA',
      'branding.accentColorDark':    '#F87171',
      'branding.backgroundColorDark':'#101012',
      'branding.surfaceColorDark':   '#222225',
      'branding.textColorDark':      '#FAFAFA',
      'branding.fontFamily':         'Inter, system-ui, sans-serif',
      'branding.fontHeading':        'Inter, system-ui, sans-serif',
      'branding.fontSizeBase':       '15px',
      'branding.theme.style':        'minimal',
      'branding.layoutVariant':      'compact',
      'branding.shadowStrength':     'soft',
      'branding.radiusBase':         '4px',
    },
  },
  {
    id: 'sunset',
    label: 'Warm Editorial',
    description: 'Sand, Kupfer und warme Erdtöne – editorial für Lifestyle, Design & Gastronomie.',
    values: {
      'branding.primaryColor':       '#9A3412',
      'branding.secondaryColor':     '#A16207',
      'branding.accentColor':        '#B45309',
      'branding.backgroundColor':    '#FAF6EF',
      'branding.surfaceColor':       '#F1E7DA',
      'branding.textColor':          '#35251D',
      'branding.primaryColorDark':   '#FDBA74',
      'branding.secondaryColorDark': '#E7C49A',
      'branding.accentColorDark':    '#FB923C',
      'branding.backgroundColorDark':'#211710',
      'branding.surfaceColorDark':   '#35261D',
      'branding.textColorDark':      '#F5E9DA',
      'branding.fontFamily':         'Work Sans, sans-serif',
      'branding.fontHeading':        'Playfair Display, serif',
      'branding.fontSizeBase':       '16px',
      'branding.theme.style':        'editorial',
      'branding.layoutVariant':      'comfortable',
      'branding.shadowStrength':     'medium',
      'branding.radiusBase':         '8px',
    },
  },
  {
    id: 'forest',
    label: 'Forest Green',
    description: 'Waldgrün, Oliv und Gold – natürlich und hochwertig für Gesundheit, Fitness & Nachhaltigkeit.',
    values: {
      'branding.primaryColor':       '#166534',
      'branding.secondaryColor':     '#4D7C0F',
      'branding.accentColor':        '#A16207',
      'branding.backgroundColor':    '#F2F7F1',
      'branding.surfaceColor':       '#FFFFFF',
      'branding.textColor':          '#18352A',
      'branding.primaryColorDark':   '#86EFAC',
      'branding.secondaryColorDark': '#BEF264',
      'branding.accentColorDark':    '#FCD34D',
      'branding.backgroundColorDark':'#101E17',
      'branding.surfaceColorDark':   '#1D3025',
      'branding.textColorDark':      '#EDF7EC',
      'branding.fontFamily':         'DM Sans, sans-serif',
      'branding.fontHeading':        'Merriweather, serif',
      'branding.fontSizeBase':       '16px',
      'branding.theme.style':        'default',
      'branding.layoutVariant':      'comfortable',
      'branding.shadowStrength':     'soft',
      'branding.radiusBase':         '18px',
    },
  },
];

/** Old (pre-Issue-#22) preset ids, mapped to the one of the 5 current ids that replaces them.
 *  Used by SettingsSeeder's migration to remap an installation's active/stored preset id. */
export const LEGACY_THEME_ID_MAP: Record<string, string> = {
  classic: 'classic',
  'neon-energy': 'classic',
  ocean: 'ocean',
  'tech-blue-magenta': 'ocean',
  'pastel-turquoise': 'ocean',
  minimal: 'minimal',
  'minimal-black-red': 'minimal',
  sunset: 'sunset',
  'navy-beige-orange': 'sunset',
  'conversion-classic': 'sunset',
  forest: 'forest',
  'fresh-peach-forest': 'forest',
  'calm-mint-rose': 'forest',
};

/** Every field a built-in template may legitimately carry in `values` - derived from the
 *  templates themselves so it never drifts out of sync with them. A stored (DB) preset's
 *  `values` are filtered through this before merging, so an old/foreign key some installation
 *  happens to have stored under a preset id - `branding.colorMode`, a retired functional color
 *  override, or any other unrelated setting - can never ride along (Issue #22 review point #6:
 *  a theme switch must never change color mode or overwrite unrelated settings). */
const ALLOWED_PRESET_VALUE_KEYS: Set<string> = new Set(
  TOP_THEME_TEMPLATES.flatMap((t) => Object.keys(t.values))
);

/**
 * Merges stored (DB) presets with the built-in templates, field-wise. For a stored entry
 * whose id matches a built-in, the SHIPPED definition always wins for any field it defines -
 * a stored copy only fills in fields the built-in doesn't have, and only among the allowed
 * preset-value keys above. This is a one-way heal, not a customization point: otherwise stale
 * pre-fix colors left over from an older app version would keep shadowing the corrected
 * built-in default forever.
 *
 * A stored entry whose id has NO built-in match is dropped, never passed through - Issue #22
 * requires exactly 5 selectable presets, always, regardless of what old/duplicate/extra preset
 * JSON an installation happens to have stored (legacy ids are remapped to one of the 5 by the
 * backend migration before this ever runs; any id still unmatched here is stale custom data
 * that must not resurrect a 6th card). The result always has exactly TOP_THEME_TEMPLATES.length
 * entries, in the same fixed order - no sorting.
 */
export function mergePresetsWithBuiltins(storedPresets: any[]): ThemeTemplate[] {
  const storedById = new Map<string, any>();
  (storedPresets || []).forEach((preset) => {
    const id = String(preset?.id || '').trim();
    if (id) storedById.set(id, preset);
  });

  return TOP_THEME_TEMPLATES.map((builtin) => {
    const stored = storedById.get(builtin.id);
    if (!stored) return builtin;
    const allowedStoredValues = Object.fromEntries(
      Object.entries(stored.values || {}).filter(([key]) => ALLOWED_PRESET_VALUE_KEYS.has(key))
    );
    return { ...stored, ...builtin, values: { ...allowedStoredValues, ...(builtin.values || {}) } };
  });
}

/**
 * Resolves the active preset's own values via the merge above - never a hardcoded duplicate
 * default or a raw, unmerged read of branding.theme.presets. Shared by the runtime
 * (ThemeContext), the admin Live Preview and BrandingSettings so an unknown/legacy active id
 * resolves the SAME way everywhere: it safely falls back to the first built-in (Classic Indigo)
 * as a base to fill gaps, rather than returning {} or exposing a 6th selectable preset. Actual
 * saved branding.* values always win over this fallback wherever the caller layers them on top.
 */
export function resolveActivePresetValues(brandingData: Record<string, string | undefined>): Record<string, string> {
  const active = String(brandingData?.['branding.theme.active'] || 'classic').trim();
  const rawPresets = String(brandingData?.['branding.theme.presets'] || '').trim();
  let stored: any[] = [];
  if (rawPresets) {
    try {
      const parsed = JSON.parse(rawPresets);
      if (Array.isArray(parsed)) stored = parsed;
    } catch {}
  }

  const merged = mergePresetsWithBuiltins(stored);
  const preset = merged.find((p) => String(p?.id || '').trim() === active);
  return (preset || merged[0])?.values || {};
}
