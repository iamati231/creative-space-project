import { mergePresetsWithBuiltins, TOP_THEME_TEMPLATES, LEGACY_THEME_ID_MAP } from './themeTemplates';

describe('mergePresetsWithBuiltins', () => {
  test('returns exactly the 5 built-ins, in their fixed order, regardless of stored input', () => {
    const merged = mergePresetsWithBuiltins([]);
    expect(merged.map((p) => p.id)).toEqual(TOP_THEME_TEMPLATES.map((p) => p.id));
    expect(merged).toHaveLength(5);
  });

  test('a stale stored copy of a built-in preset cannot shadow the shipped (corrected) colors', () => {
    const builtin = TOP_THEME_TEMPLATES.find((p) => p.id === 'ocean')!;
    const staleStoredCopy = {
      id: 'ocean',
      label: builtin.label,
      description: builtin.description,
      // Pre-Issue-#22 default - simulates an installation whose branding.theme.presets JSON
      // predates the 5-theme catalog rewrite.
      values: { ...builtin.values, 'branding.primaryColor': '#0D99D8' },
    };

    const merged = mergePresetsWithBuiltins([staleStoredCopy]);
    const result = merged.find((p) => p.id === 'ocean')!;

    expect(result.values['branding.primaryColor']).toBe(builtin.values['branding.primaryColor']);
  });

  test('an id with no built-in match (legacy or genuinely custom) is dropped, never a 6th card', () => {
    const custom = { id: 'my-custom', label: 'My Custom', description: 'x', values: { 'branding.primaryColor': '#123456' } };
    const legacyLeftover = { id: 'tech-blue-magenta', label: 'stale', description: 'stale', values: {} };

    const merged = mergePresetsWithBuiltins([custom, legacyLeftover]);

    expect(merged).toHaveLength(5);
    expect(merged.map((p) => p.id)).toEqual(TOP_THEME_TEMPLATES.map((p) => p.id));
  });

  test('a stored field outside the built-in value keys is dropped, never passed through (Issue #22 point #6)', () => {
    const builtin = TOP_THEME_TEMPLATES.find((p) => p.id === 'classic')!;
    const stored = {
      id: 'classic',
      label: builtin.label,
      description: builtin.description,
      values: { 'branding.someNewOverride': '#abcdef', 'branding.colorMode': 'dark' },
    };

    const merged = mergePresetsWithBuiltins([stored]);
    const result = merged.find((p) => p.id === 'classic')!;

    expect(result.values['branding.someNewOverride']).toBeUndefined();
    expect(result.values['branding.colorMode']).toBeUndefined();
    expect(result.values['branding.primaryColor']).toBe(builtin.values['branding.primaryColor']);
  });
});

describe('TOP_THEME_TEMPLATES', () => {
  test('has exactly 5 entries, each with a complete light+dark 6-color set', () => {
    expect(TOP_THEME_TEMPLATES).toHaveLength(5);
    TOP_THEME_TEMPLATES.forEach((preset) => {
      ['backgroundColor', 'surfaceColor', 'textColor', 'primaryColor', 'secondaryColor', 'accentColor'].forEach((role) => {
        expect(preset.values[`branding.${role}`]).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(preset.values[`branding.${role}Dark`]).toMatch(/^#[0-9A-Fa-f]{6}$/);
      });
    });
  });

  test('ids are unique and match the canonical Issue #22 order', () => {
    expect(TOP_THEME_TEMPLATES.map((p) => p.id)).toEqual(['classic', 'ocean', 'minimal', 'sunset', 'forest']);
  });
});

describe('LEGACY_THEME_ID_MAP', () => {
  test('every legacy id maps to one of the 5 current built-in ids', () => {
    const currentIds = new Set(TOP_THEME_TEMPLATES.map((p) => p.id));
    Object.values(LEGACY_THEME_ID_MAP).forEach((newId) => expect(currentIds.has(newId)).toBe(true));
  });

  test('covers all 13 pre-Issue-#22 preset ids', () => {
    expect(Object.keys(LEGACY_THEME_ID_MAP).sort()).toEqual(
      [
        'classic', 'neon-energy', 'ocean', 'tech-blue-magenta', 'pastel-turquoise',
        'minimal', 'minimal-black-red', 'sunset', 'navy-beige-orange', 'conversion-classic',
        'forest', 'fresh-peach-forest', 'calm-mint-rose',
      ].sort()
    );
  });
});
