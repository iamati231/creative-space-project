import { getAosConfig, prefersReducedMotion } from './aosConfig';

function mockMatchMedia(matches) {
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
  }));
}

describe('getAosConfig', () => {
  it('returns duration:0 and once:true when prefers-reduced-motion is set', () => {
    mockMatchMedia(true);
    expect(getAosConfig()).toEqual({ duration: 0, once: true });
  });

  it('returns normal animation config when no reduced-motion preference is set', () => {
    mockMatchMedia(false);
    const config = getAosConfig();
    expect(config.duration).toBe(800);
    expect(config.once).toBe(true);
  });
});

describe('prefersReducedMotion', () => {
  it('reflects the matchMedia query result', () => {
    mockMatchMedia(true);
    expect(prefersReducedMotion()).toBe(true);
    mockMatchMedia(false);
    expect(prefersReducedMotion()).toBe(false);
  });
});
