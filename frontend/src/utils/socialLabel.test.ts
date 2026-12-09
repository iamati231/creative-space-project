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
    expect(socialLabel({ icon })).toBe(name);
  });

  test('an explicit label wins over the icon', () => {
    expect(socialLabel({ icon: 'fab fa-twitter', label: ' Unser Blog ' })).toBe('Unser Blog');
  });

  test('a blank label falls back to the icon, and a missing or unknown icon to a generic name', () => {
    expect(socialLabel({ icon: 'fab fa-instagram', label: '  ' })).toBe('Instagram');
    expect(socialLabel({})).toBe('Social Media');
    expect(socialLabel({ icon: 'fas' })).toBe('Social Media');
  });
});
