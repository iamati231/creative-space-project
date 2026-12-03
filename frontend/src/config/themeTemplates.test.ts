import { mergePresetsWithBuiltins, TOP_THEME_TEMPLATES } from './themeTemplates';

describe('mergePresetsWithBuiltins', () => {
  test('a stale stored copy of a built-in preset cannot shadow the shipped (corrected) colors', () => {
    const builtin = TOP_THEME_TEMPLATES.find((p) => p.id === 'ocean')!;
    const staleStoredCopy = {
      id: 'ocean',
      label: builtin.label,
      description: builtin.description,
      // Pre-fix default (see SettingsSeeder.THEME_COLOR_FIXES) - simulates an installation
      // whose branding.theme.presets JSON predates the WCAG-contrast correction.
      values: { ...builtin.values, 'branding.primaryColor': '#0EA5E9' },
    };

    const merged = mergePresetsWithBuiltins([staleStoredCopy]);
    const result = merged.find((p) => p.id === 'ocean')!;

    expect(result.values['branding.primaryColor']).toBe(builtin.values['branding.primaryColor']);
  });

  test('a genuinely custom preset (an id with no built-in match) passes through unchanged', () => {
    const custom = { id: 'my-custom', label: 'My Custom', description: 'x', values: { 'branding.primaryColor': '#123456' } };
    const merged = mergePresetsWithBuiltins([custom]);
    expect(merged.find((p) => p.id === 'my-custom')).toEqual(custom);
  });

  test('a stored field the built-in does not define is still preserved (forward-compat)', () => {
    const builtin = TOP_THEME_TEMPLATES.find((p) => p.id === 'classic')!;
    const stored = {
      id: 'classic',
      label: builtin.label,
      description: builtin.description,
      values: { 'branding.someNewOverride': '#abcdef' },
    };

    const merged = mergePresetsWithBuiltins([stored]);
    const result = merged.find((p) => p.id === 'classic')!;

    expect(result.values['branding.someNewOverride']).toBe('#abcdef');
    expect(result.values['branding.primaryColor']).toBe(builtin.values['branding.primaryColor']);
  });
});
