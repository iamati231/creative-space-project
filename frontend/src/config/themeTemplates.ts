export type ThemeTemplate = {
  id: string;
  label: string;
  description: string;
  values: Record<string, string>;
};

// Note: branding.colorMode is intentionally never set here — color mode (light/dark/auto)
// is a separate, visitor/admin-controlled concern from theme/preset choice (see themePalette.ts).
export const TOP_THEME_TEMPLATES: ThemeTemplate[] = [
  // ── Behalten ──────────────────────────────────────────────────────────────
  {
    id: 'classic',
    label: 'Classic Indigo',
    description: 'Klarer Business-Look in Indigo.',
    values: {
      'branding.primaryColor':   '#6366F1',
      'branding.secondaryColor': '#8B5CF6',
      'branding.accentColor':    '#EC4899',
      'branding.backgroundColor':'#F8FAFC',
      'branding.surfaceColor':   '#FFFFFF',
      'branding.textColor':      '#0F172A',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'medium',
    },
  },

  // ── B2B & Tech ────────────────────────────────────────────────────────────
  {
    id: 'tech-blue-magenta',
    label: 'Tech Blue & Magenta',
    description: 'B2B/Tech – Dunkelblau trifft Cyan & Magenta für Vertrauen + Innovation.',
    values: {
      'branding.primaryColor':   '#0A2540',
      'branding.secondaryColor': '#009AB9',
      'branding.accentColor':    '#FF007F',
      'branding.backgroundColor':'#F8FAFC',
      'branding.surfaceColor':   '#EEF4FF',
      'branding.textColor':      '#0A2540',
      'branding.theme.style':    'editorial',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'medium',
    },
  },
  {
    id: 'minimal-black-red',
    label: 'Minimal Black & Red',
    description: 'Tech-Startup – maximale Klarheit, Rot als starker CTA-Akzent.',
    values: {
      'branding.primaryColor':   '#000000',
      'branding.secondaryColor': '#1A1A1A',
      'branding.accentColor':    '#E63946',
      'branding.backgroundColor':'#FFFFFF',
      'branding.surfaceColor':   '#F5F5F5',
      'branding.textColor':      '#000000',
      'branding.theme.style':    'editorial',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'soft',
    },
  },
  {
    id: 'navy-beige-orange',
    label: 'Navy, Beige & Orange',
    description: 'B2B – Seriosität trifft spielerische Leichtigkeit.',
    values: {
      'branding.primaryColor':   '#002B5B',
      'branding.secondaryColor': '#1A4A8A',
      'branding.accentColor':    '#F2A900',
      'branding.backgroundColor':'#FAF8F5',
      'branding.surfaceColor':   '#F4E1D2',
      'branding.textColor':      '#002B5B',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'medium',
    },
  },

  // ── E-Commerce & Lifestyle ────────────────────────────────────────────────
  {
    id: 'conversion-classic',
    label: 'Conversion Classic',
    description: 'E-Commerce – Off-White + Navy + leuchtendes Orange für maximale Conversion.',
    values: {
      'branding.primaryColor':   '#002B5B',
      'branding.secondaryColor': '#1A3A70',
      'branding.accentColor':    '#FF6B35',
      'branding.backgroundColor':'#FAF9F6',
      'branding.surfaceColor':   '#FFFFFF',
      'branding.textColor':      '#0F172A',
      'branding.theme.style':    'vibrant',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'medium',
    },
  },
  {
    id: 'neon-energy',
    label: 'Neon Energy',
    description: 'E-Commerce/Gaming – Tiefes Lila & Neonpink. Bold, jugendlich, expressiv.',
    values: {
      'branding.primaryColor':   '#4A00E0',
      'branding.secondaryColor': '#8B00FF',
      'branding.accentColor':    '#FF007F',
      'branding.backgroundColor':'#0D0D0D',
      'branding.surfaceColor':   '#1A0A2E',
      'branding.textColor':      '#F5F5F5',
      'branding.theme.style':    'vibrant',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'strong',
    },
  },
  {
    id: 'pastel-turquoise',
    label: 'Pastel & Turquoise',
    description: 'Lifestyle/E-Commerce – Warmes Beige trifft Türkis & lebhaftes Pink.',
    values: {
      'branding.primaryColor':   '#1A9E9E',
      'branding.secondaryColor': '#2EA297',
      'branding.accentColor':    '#FF69B4',
      'branding.backgroundColor':'#FFFCF5',
      'branding.surfaceColor':   '#F0FFFE',
      'branding.textColor':      '#1A3A3A',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'soft',
    },
  },

  // ── Health, Fitness & Nachhaltigkeit ──────────────────────────────────────
  {
    id: 'fresh-peach-forest',
    label: 'Fresh Peach & Forest',
    description: 'Health/Eco – Pfirsich & Orange trifft tiefes Waldgrün. Natürlich & vital.',
    values: {
      'branding.primaryColor':   '#013220',
      'branding.secondaryColor': '#1CA34E',
      'branding.accentColor':    '#FFA500',
      'branding.backgroundColor':'#FFF8F2',
      'branding.surfaceColor':   '#F0FFF4',
      'branding.textColor':      '#1A2B1A',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'soft',
    },
  },
  {
    id: 'calm-mint-rose',
    label: 'Calm Mint & Soft Rose',
    description: 'Wellness/Mental Health – Mintgrün & sanftes Rosa. Beruhigend & harmonisch.',
    values: {
      'branding.primaryColor':   '#2D7D56',
      'branding.secondaryColor': '#63967D',
      'branding.accentColor':    '#FF9AAB',
      'branding.backgroundColor':'#F0FFF8',
      'branding.surfaceColor':   '#FFF0F5',
      'branding.textColor':      '#1A3A2A',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'soft',
    },
  },

  // ── Legacy-Presets (vormals nur in SettingsSeeder.java als unvollständiges
  //    JSON geführt; hier vervollständigt, gleiche IDs, keine neuen Themes) ───
  {
    id: 'ocean',
    label: 'Ocean Breeze',
    description: 'Frischer, moderner Look in Türkis/Blau.',
    values: {
      'branding.primaryColor':   '#0D99D8',
      'branding.secondaryColor': '#12A191',
      'branding.accentColor':    '#22C55E',
      'branding.backgroundColor':'#F8FAFC',
      'branding.surfaceColor':   '#FFFFFF',
      'branding.textColor':      '#0F172A',
      'branding.fontFamily':     'DM Sans, sans-serif',
      'branding.fontHeading':    'Montserrat, sans-serif',
      'branding.fontSizeBase':   '16px',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'medium',
    },
  },
  {
    id: 'sunset',
    label: 'Sunset Creative',
    description: 'Warmes, kreatives Farbschema.',
    values: {
      'branding.primaryColor':   '#E66A14',
      'branding.secondaryColor': '#EF4444',
      'branding.accentColor':    '#F59E0B',
      'branding.backgroundColor':'#F8FAFC',
      'branding.surfaceColor':   '#FFFFFF',
      'branding.textColor':      '#0F172A',
      'branding.fontFamily':     'Work Sans, sans-serif',
      'branding.fontHeading':    'Playfair Display, serif',
      'branding.fontSizeBase':   '17px',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'medium',
    },
  },
  {
    id: 'forest',
    label: 'Forest Calm',
    description: 'Natürliche, ruhige Grüntöne.',
    values: {
      'branding.primaryColor':   '#16A34A',
      'branding.secondaryColor': '#1CA34E',
      'branding.accentColor':    '#84CC16',
      'branding.backgroundColor':'#F8FAFC',
      'branding.surfaceColor':   '#FFFFFF',
      'branding.textColor':      '#0F172A',
      'branding.fontFamily':     'Nunito, sans-serif',
      'branding.fontHeading':    'Merriweather, serif',
      'branding.fontSizeBase':   '16px',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'medium',
    },
  },
  {
    id: 'minimal',
    label: 'Minimal Mono',
    description: 'Reduziert, kontrastreich, kompakt.',
    values: {
      'branding.primaryColor':   '#334155',
      'branding.secondaryColor': '#64748B',
      'branding.accentColor':    '#0EA5E9',
      'branding.backgroundColor':'#F8FAFC',
      'branding.surfaceColor':   '#FFFFFF',
      'branding.textColor':      '#0F172A',
      'branding.fontFamily':     'Source Sans 3, sans-serif',
      'branding.fontHeading':    'Oswald, sans-serif',
      'branding.fontSizeBase':   '15px',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'compact',
      'branding.shadowStrength': 'soft',
    },
  },
];

/**
 * Merges stored (DB) presets with the built-in templates, field-wise. For a stored entry
 * whose id matches a built-in, the SHIPPED definition always wins for any field it defines -
 * a stored copy only fills in fields the built-in doesn't have. This is a one-way heal, not a
 * customization point: otherwise stale pre-fix colors left over from an older app version
 * (e.g. before a WCAG-contrast correction) would keep shadowing the corrected built-in
 * default forever. A genuinely custom preset (an id with no built-in match) passes through
 * unchanged.
 */
export function mergePresetsWithBuiltins(storedPresets: any[]): ThemeTemplate[] {
  const byId = new Map<string, ThemeTemplate>();
  TOP_THEME_TEMPLATES.forEach((preset) => byId.set(String(preset.id).trim(), preset));
  (storedPresets || []).forEach((preset) => {
    const id = String(preset?.id || '').trim();
    if (!id) return;
    const builtin = byId.get(id);
    byId.set(id, builtin
      ? { ...preset, ...builtin, values: { ...(preset.values || {}), ...(builtin.values || {}) } }
      : preset);
  });

  const merged = Array.from(byId.values());
  merged.sort((a, b) => {
    if (a.id === 'classic') return -1;
    if (b.id === 'classic') return 1;
    return String(a.label || '').localeCompare(String(b.label || ''));
  });
  return merged;
}
