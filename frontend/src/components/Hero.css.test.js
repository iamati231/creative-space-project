const fs = require('fs');
const path = require('path');
const { findRuleBody, parseRules } = require('../utils/cssRules');

/**
 * The text of the hero variants is white on a dark band or on a scrim, never on the picture itself. A picture can have any
 * colour, so the worst one is taken: a white one. What the text stays above is WCAG AA for normal text (4.5:1), for the
 * heading too although large text would need only 3:1. The numbers are read from App.css, so that lightening the scrim or the
 * band cannot pass unnoticed.
 */
const css = fs.readFileSync(path.join(__dirname, '..', 'App.css'), 'utf8');

const AA = 4.5;
const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

const channel = (value) => {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
};
/** `colour` at `alpha` over `backdrop`, per channel in sRGB (which is also what color-mix(in srgb) does). */
const over = (colour, alpha, backdrop) => colour.map((c, i) => c * alpha + backdrop[i] * (1 - alpha));
const hex = (text) => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16));

const bodyOf = (selector) => {
  const body = findRuleBody(css, selector);
  expect(body).not.toBeNull();
  return body;
};
const numberIn = (body, pattern) => {
  const match = body.match(pattern);
  expect(match).not.toBeNull();
  return Number(match[1]);
};

/** The lowest contrast of the hero's two texts on a backdrop: the heading, and the subtitle with its alpha and its opacity. */
function lowestContrastOn(backdrop) {
  expect(bodyOf('.hero h1,.hero-title')).toMatch(/color:\s*white/);
  const subtitle = bodyOf('.hero p,.hero-subtitle');
  const alpha =
    numberIn(subtitle, /color:\s*rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([0-9.]+)\s*\)/) * numberIn(subtitle, /opacity:\s*([0-9.]+)/);
  return Math.min(contrast(WHITE, backdrop), contrast(over(WHITE, alpha, backdrop), backdrop));
}

describe('the editorial scrim', () => {
  it('keeps the heading and the subtitle above AA on the whitest picture', () => {
    const scrim = numberIn(bodyOf('.hero-editorial::before'), /background:\s*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*([0-9.]+)\s*\)/);
    expect(lowestContrastOn(over(BLACK, scrim, WHITE))).toBeGreaterThanOrEqual(AA);
  });

  it('lies over the picture and under the text: the order of the layers is not the DOM order', () => {
    const z = (selector) => numberIn(bodyOf(selector), /z-index:\s*(\d+)/);
    expect(z('.hero-editorial__image')).toBeLessThan(z('.hero-editorial::before'));
    expect(z('.hero-editorial::before')).toBeLessThan(z('.hero-editorial .container'));
  });

  it('is not there without a picture, which has the band as its background', () => {
    expect(bodyOf('.hero-editorial--plain::before')).toMatch(/content:\s*none/);
  });
});

describe('the ring of the keyboard focus on a hero', () => {
  // WCAG 1.4.11: the indicator of a focused control needs 3:1 on what is next to it. The themed ring (--focus-ring) is a mid-tone
  // brand colour, which App.css's note on the header (#30) measures at 1.4:1 to 2.7:1 on a dark photo; the hero's own buttons sit on
  // the same dark band, scrim and photo, so they get the same white ring.
  const RING = 3;
  const rule = () => parseRules(css).find((r) => /^\.hero\s/.test(r.selector) && /:focus-visible/.test(r.selector));

  it('is white on the buttons and on the arrow of every variant, the default one included', () => {
    expect(rule()).toBeDefined();
    expect(rule().selector).toMatch(/\.btn/);
    expect(rule().selector).toMatch(/\.scroll-down/);
    expect(rule().body).toMatch(/outline-color:\s*#fff(?:fff)?\s*;/i);
  });

  it('keeps 3:1 on the brightest thing it can be next to: the band, the scrim over the whitest picture, the default hero over the whitest photo', () => {
    const mix = bodyOf('.hero.hero-split,.hero.hero-editorial,.hero.hero-bento').match(/color-mix\(\s*in srgb\s*,\s*(#[0-9a-fA-F]{6})\s+([0-9.]+)%/);
    const scrim = numberIn(bodyOf('.hero-editorial::before'), /background:\s*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*([0-9.]+)\s*\)/);
    const overlay = numberIn(bodyOf('.hero'), /linear-gradient\(\s*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*([0-9.]+)\s*\)/);
    const brightest = [over(hex(mix[1]), Number(mix[2]) / 100, WHITE), over(BLACK, scrim, WHITE), over(BLACK, overlay, WHITE)];
    for (const backdrop of brightest) expect(contrast(WHITE, backdrop)).toBeGreaterThanOrEqual(RING);
  });
});

describe('information that is only there on hover', () => {
  // A touch screen has no hover and a keyboard has none either: nothing of a hero may be shown by it, so the variants have no
  // rule that reacts to the pointer at all (the buttons' own hover is a colour, and is theirs).
  it('is not in the variants: none of their rules is a :hover rule, and none of them hides something until it is hovered', () => {
    const own = parseRules(css).filter((rule) => /\.hero-(split|editorial|bento)/.test(rule.selector));
    expect(own.length).toBeGreaterThan(5);
    expect(own.filter((rule) => /:hover|:focus-within/.test(rule.selector))).toEqual([]);
    expect(own.filter((rule) => /(display:\s*none|visibility:\s*hidden|opacity:\s*0\s*[;}]|clip:|clip-path:)/.test(rule.body)).map((rule) => rule.selector)).toEqual([]);
  });
});

describe('the band of split, bento and editorial without a picture', () => {
  const band = () => bodyOf('.hero.hero-split,.hero.hero-editorial,.hero.hero-bento');

  it('has a colour for browsers that do not know color-mix, and the text is readable on it', () => {
    const solid = band().match(/background:\s*(#[0-9a-fA-F]{6})\s*;/);
    expect(solid).not.toBeNull();
    expect(lowestContrastOn(hex(solid[1]))).toBeGreaterThanOrEqual(AA);
  });

  it('is that colour mixed with the primary colour of the theme, and the text is readable on any primary colour: the whitest is the worst', () => {
    const mix = band().match(/background:\s*color-mix\(\s*in srgb\s*,\s*(#[0-9a-fA-F]{6})\s+([0-9.]+)%\s*,\s*var\(--primary-color\)\s*\)/);
    expect(mix).not.toBeNull();
    expect(lowestContrastOn(over(hex(mix[1]), Number(mix[2]) / 100, WHITE))).toBeGreaterThanOrEqual(AA);
  });

  it('asks for no picture: the default hero has an external one, which none of the variants may request', () => {
    expect(band()).not.toMatch(/url\(/);
  });
});
