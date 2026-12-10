import fs from 'fs';
import path from 'path';
import { isHashLink, safeCssUrl, safeHref, safeMailto, safeMediaSrc } from './safeUrl';

// What a URL may be is decided by shared/url-safety-vectors.json. The backend's UrlSafetyTest reads the same file
// (UrlSafety.java applies these rules when a value is written), so both sides give the same answer for every case:
// a case is added to that file, not to this one.

type Outcome = 'ok' | 'empty' | 'refuse';
type VectorCase = { value: string | null; both?: Outcome; link?: Outcome; media?: Outcome; returns?: string };
type Vectors = {
  forbiddenCodePointRanges: Array<[string, string, string]>;
  groups: Array<{ name: string; cases: VectorCase[] }>;
};

const vectors: Vectors = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../shared/url-safety-vectors.json'), 'utf8'));

/** `{U+XXXX}` in the file stands for one code point, so invisible characters stay visible there. */
const expand = (text: string) => text.replace(/\{U\+([0-9A-Fa-f]{4,6})\}/g, (_match, hex: string) => String.fromCodePoint(parseInt(hex, 16)));

const sharedCases = vectors.groups.flatMap((group) =>
  group.cases.map((c) => ({
    group: group.name,
    value: c.value === null ? null : expand(c.value),
    link: (c.link ?? c.both) as Outcome,
    media: (c.media ?? c.both) as Outcome,
    returns: c.returns === undefined ? undefined : expand(c.returns),
  })),
);

describe.each([
  ['link', safeHref, 'link'],
  ['media', safeMediaSrc, 'media'],
] as const)('the shared cases, as %s', (_context, check, key) => {
  test.each(sharedCases.map((c) => [c.group, c.value, c[key], c.returns] as const))('%s: %j is %s', (_group, value, outcome, returns) => {
    const result = check(value);
    if (outcome === 'ok') {
      expect(result).toBe(returns ?? (value as string).replace(/^ +| +$/g, ''));
    } else {
      expect(result).toBeUndefined();
    }
  });
});

describe('characters that are never allowed in a URL', () => {
  const ranges = vectors.forbiddenCodePointRanges.map(([from, to]) => [parseInt(from, 16), parseInt(to, 16)] as const);
  const listedAsForbidden = (codePoint: number) => ranges.some(([from, to]) => codePoint >= from && codePoint <= to);
  // The ends of every listed range, the middle, and the code point on each side of it.
  const probes = Array.from(new Set(ranges.flatMap(([from, to]) => [from - 1, from, Math.floor((from + to) / 2), to, to + 1])))
    .filter((codePoint) => codePoint >= 0)
    .sort((a, b) => a - b);

  test.each(probes.map((codePoint) => [codePoint.toString(16).toUpperCase().padStart(4, '0'), codePoint] as const))(
    'U+%s is refused exactly when the vectors file lists it',
    (_hex, codePoint) => {
      const character = String.fromCodePoint(codePoint);
      const forbidden = listedAsForbidden(codePoint);
      [safeHref, safeMediaSrc].forEach((check) => {
        expect(check(`https://example.org/a${character}b`) !== undefined).toBe(!forbidden);
        if (forbidden) {
          // not removed as if it were a space: around a value it is refused as well
          expect(check(`${character}https://example.org/`)).toBeUndefined();
          expect(check(`https://example.org/${character}`)).toBeUndefined();
        }
      });
    },
  );
});

describe('what only the frontend decides', () => {
  test('rejects values that are not strings', () => {
    [undefined, null, 42, true, {}, ['https://example.org']].forEach((value) => {
      expect(safeHref(value)).toBeUndefined();
      expect(safeMediaSrc(value)).toBeUndefined();
    });
  });

  test('rejects a value longer than 2048 characters, and the spaces around it do not count', () => {
    expect(safeHref(`https://example.org/${'a'.repeat(2100)}`)).toBeUndefined();
    expect(safeHref(`https://example.org/${'a'.repeat(2000)}`)).toBeDefined();
    expect(safeHref(`${' '.repeat(100)}https://example.org/${'a'.repeat(2000)}${' '.repeat(100)}`)).toBe(`https://example.org/${'a'.repeat(2000)}`);
  });

  test('an HTML-entity spelling of the scheme stays a relative value: React does not decode entities in attributes', () => {
    // "&#106;avascript:" is not a scheme to the URL parser (it has "&#" in it), so a click resolves it as a path.
    expect(safeHref('&#106;avascript:alert(1)')).toBe('&#106;avascript:alert(1)');
    const a = document.createElement('a');
    a.setAttribute('href', '&#106;avascript:alert(1)');
    expect(new URL(a.href).origin).toBe(window.location.origin); // resolved as a path of the page, not as a script URL
  });

  test('mailto and tel are links, not media: the allowed schemes depend on the usage', () => {
    expect(safeHref('mailto:hallo@example.org')).toBeDefined();
    expect(safeMediaSrc('mailto:hallo@example.org')).toBeUndefined();
  });
});

describe('safeCssUrl', () => {
  test('quotes an allowed value', () => {
    expect(safeCssUrl('https://example.org/a.png')).toBe('url("https://example.org/a.png")');
    expect(safeCssUrl('/api/public/assets/a.png')).toBe('url("/api/public/assets/a.png")');
  });

  test('a value that tries to close url() and add a layer stays inside one quoted string', () => {
    const css = safeCssUrl('https://example.org/a.png), url(https://tracker.example/pixel.png');
    expect(css).toBe('url("https://example.org/a.png), url(https://tracker.example/pixel.png")');
    // one url( that opens the value, the rest is text inside the quotes
    expect(css!.startsWith('url("') && css!.endsWith('")')).toBe(true);
    expect(css!.slice(5, -2)).not.toContain('"');
  });

  test('a double quote in the value is encoded, so it cannot end the string', () => {
    expect(safeCssUrl('https://example.org/a".png')).toBe('url("https://example.org/a%22.png")');
  });

  test('a backslash or a control character is refused (they would escape the quoted string)', () => {
    expect(safeCssUrl('https://example.org/a\\")')).toBeUndefined();
    expect(safeCssUrl('https://example.org/a\n.png')).toBeUndefined();
  });

  test.each(['javascript:alert(1)', 'data:image/png;base64,iVBORw0KGgo=', '', undefined])('rejects %j', (value) => {
    expect(safeCssUrl(value)).toBeUndefined();
  });
});

describe('safeMailto', () => {
  test('builds a mailto link, with the subject encoded', () => {
    expect(safeMailto('anna@example.org')).toBe('mailto:anna@example.org');
    expect(safeMailto(' anna@example.org ', 'Re: Hallo & bcc=x')).toBe('mailto:anna@example.org?subject=Re%3A%20Hallo%20%26%20bcc%3Dx');
    expect(safeMailto("o'brien@example.ie")).toBe("mailto:o'brien@example.ie");
  });

  test.each([
    'anna@example.org?bcc=evil@example.org',
    'anna@example.org&body=x',
    'anna@example.org#x',
    'anna example@example.org',
    'anna@example.org\nBcc: evil@example.org',
    'anna@example.org\n', // a control character is refused before the spaces around the address are removed
    '\tanna@example.org',
    'ohne-at-zeichen',
    '',
    undefined,
  ])('refuses the address %j', (address) => {
    expect(safeMailto(address)).toBeUndefined();
  });
});

describe('isHashLink', () => {
  test.each(['#contact', '#hero', '#blog-2', '#_x'])('%j is an anchor the site scrolls to', (value) => {
    expect(isHashLink(value)).toBe(true);
  });

  test.each(['#', '#1abc', '#a b', '#a#b', 'contact', '/#contact', 'https://example.org/#x', 'javascript:alert(1)', undefined, null])(
    '%j is not',
    (value) => {
      expect(isHashLink(value)).toBe(false);
    },
  );
});
