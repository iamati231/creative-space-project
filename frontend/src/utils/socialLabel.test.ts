import { socialLabel } from './socialLabel';

describe('socialLabel', () => {
  test.each([
    ['fab fa-facebook-f', 'Facebook'],
    ['fab fa-twitter', 'Twitter'],
    ['fab fa-instagram', 'Instagram'],
    ['fab fa-linkedin-in', 'LinkedIn'],
    ['fa-brands fa-youtube', 'YouTube'],
    ['fa-brands fa-x-twitter', 'X'],
    ['fab fa-fw fa-github', 'GitHub'],
  ])('the seeded and common icon classes "%s" are named %s', (icon, name) => {
    expect(socialLabel({ icon }).label).toBe(name);
  });

  test('a brand-derived label has kind "brand" (language-neutral, no lang mark)', () => {
    expect(socialLabel({ icon: 'fab fa-linkedin-in' }).kind).toBe('brand');
    expect(socialLabel({ icon: 'fab fa-twitter' }).kind).toBe('brand');
  });

  test('an explicit label wins over the icon and has kind "custom"', () => {
    const result = socialLabel({ icon: 'fab fa-twitter', label: ' Unser Blog ' });
    expect(result.label).toBe('Unser Blog');
    expect(result.kind).toBe('custom');
  });

  test('a blank label falls back to the icon; a missing or unknown icon gives "Social Media" with kind "generic"', () => {
    expect(socialLabel({ icon: 'fab fa-instagram', label: '  ' }).label).toBe('Instagram');
    expect(socialLabel({}).label).toBe('Social Media');
    expect(socialLabel({}).kind).toBe('generic');
    expect(socialLabel({ icon: 'fas' }).label).toBe('Social Media');
    expect(socialLabel({ icon: 'fas' }).kind).toBe('generic');
  });
});
