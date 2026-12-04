import { typeTokens, spaceTokens } from './designTokens';

describe('designTokens', () => {
  it('exports type tokens with clamp() values', () => {
    Object.entries(typeTokens).forEach(([key, value]) => {
      expect(key).toMatch(/^--type-/);
      expect(value).toMatch(/^clamp\(/);
    });
  });

  it('type tokens cover h1-h6 and body/small/label', () => {
    const keys = Object.keys(typeTokens);
    ['--type-h1', '--type-h2', '--type-h3', '--type-h4', '--type-h5', '--type-h6',
     '--type-body', '--type-small', '--type-label'].forEach(k => {
      expect(keys).toContain(k);
    });
  });

  it('exports space tokens as rem values', () => {
    Object.entries(spaceTokens).forEach(([key, value]) => {
      expect(key).toMatch(/^--space-/);
      expect(value).toMatch(/rem$/);
    });
  });

  it('space tokens cover steps 1-16 (no 13 or 15)', () => {
    const keys = Object.keys(spaceTokens);
    [1,2,3,4,5,6,7,8,9,10,11,12,14,16].forEach(n => {
      expect(keys).toContain(`--space-${n}`);
    });
    expect(keys).not.toContain('--space-13');
    expect(keys).not.toContain('--space-15');
  });

  it('space-4 is 1rem (16px base)', () => {
    expect(spaceTokens['--space-4']).toBe('1rem');
  });
});
