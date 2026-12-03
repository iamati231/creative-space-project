export type ThemeTemplate = {
  id: string;
  label: string;
  description: string;
  values: Record<string, string>;
};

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
      'branding.colorMode':      'auto',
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
      'branding.secondaryColor': '#00D4FF',
      'branding.accentColor':    '#FF007F',
      'branding.backgroundColor':'#F8FAFC',
      'branding.surfaceColor':   '#EEF4FF',
      'branding.textColor':      '#0A2540',
      'branding.colorMode':      'auto',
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
      'branding.colorMode':      'auto',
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
      'branding.colorMode':      'auto',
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
      'branding.colorMode':      'auto',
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
      'branding.colorMode':      'dark',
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
      'branding.secondaryColor': '#40E0D0',
      'branding.accentColor':    '#FF69B4',
      'branding.backgroundColor':'#FFFCF5',
      'branding.surfaceColor':   '#F0FFFE',
      'branding.textColor':      '#1A3A3A',
      'branding.colorMode':      'auto',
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
      'branding.secondaryColor': '#22C55E',
      'branding.accentColor':    '#FFA500',
      'branding.backgroundColor':'#FFF8F2',
      'branding.surfaceColor':   '#F0FFF4',
      'branding.textColor':      '#1A2B1A',
      'branding.colorMode':      'auto',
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
      'branding.secondaryColor': '#98E6C0',
      'branding.accentColor':    '#FF9AAB',
      'branding.backgroundColor':'#F0FFF8',
      'branding.surfaceColor':   '#FFF0F5',
      'branding.textColor':      '#1A3A2A',
      'branding.colorMode':      'auto',
      'branding.theme.style':    'minimal',
      'branding.layoutVariant':  'comfortable',
      'branding.shadowStrength': 'soft',
    },
  },
];
