import { isHashLink, safeCssUrl, safeHref, safeMailto, safeMediaSrc } from './safeUrl';

// The same table is in the backend's UrlSafetyTest (UrlSafety.java applies these rules when a value is written):
// a case added here belongs there too.
describe('safeHref (links: relative, #anchor, http, https, mailto, tel)', () => {
  test.each([
    '#hero',
    '#',
    '/',
    '/impressum',
    '/api/public/assets/logo.png',
    './seite',
    '../seite',
    'seite/unterseite',
    '?x=1',
    'https://example.org/a?b=1&c=2#d',
    'http://example.org',
    'HTTPS://EXAMPLE.ORG/Pfad',
    '//cdn.example.org/x',
    'mailto:hallo@example.org',
    'mailto:hallo@example.org?subject=Guten%20Tag',
    'tel:+4930123456',
    'tel:+49 30 123 456',
  ])('keeps %j as written', (value) => {
    expect(safeHref(value)).toBe(value);
  });

  test('trims surrounding whitespace and returns the trimmed value', () => {
    expect(safeHref('  https://example.org/  ')).toBe('https://example.org/');
  });

  test.each([
    ['javascript:alert(1)', 'the plain script scheme'],
    ['JaVaScRiPt:alert(1)', 'mixed case'],
    ['  javascript:alert(1)', 'leading spaces, which a browser strips'],
    ['java\tscript:alert(1)', 'a tab inside the scheme, which a browser drops'],
    ['java\nscript:alert(1)', 'a newline inside the scheme'],
    ['java\rscript:alert(1)', 'a carriage return inside the scheme'],
    ['\u0000javascript:alert(1)', 'a leading NUL'],
    ['\u0001javascript:alert(1)', 'a leading control character'],
    ['java\u200bscript:alert(1)', 'a zero-width space inside the scheme'],
    ['\u202ejavascript:alert(1)', 'a right-to-left override'],
    ['vbscript:msgbox(1)', 'vbscript'],
    ['data:text/html,<script>alert(1)</script>', 'data: HTML'],
    ['data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==', 'base64 data: HTML'],
    ['data:image/png;base64,iVBORw0KGgo=', 'data: is not allowed even for an image'],
    ['file:///etc/passwd', 'file:'],
    ['blob:https://example.org/3f2a', 'blob:'],
    ['ftp://example.org/a', 'ftp:'],
    ['about:blank', 'about:'],
    ['view-source:https://example.org', 'view-source:'],
    ['intent://example.org#Intent;scheme=https;end', 'intent:'],
    ['https:\\\\example.org', 'a backslash, which a browser reads as a slash'],
    ['/\\example.org', 'a backslash after a slash'],
    ['http://', 'a host that is missing'],
    ['https://[::1', 'an unterminated IPv6 host'],
    [`https://example.org/${'a'.repeat(2100)}`, 'longer than 2048 characters'],
    ['', 'empty'],
    ['   ', 'only whitespace'],
  ])('rejects %j (%s)', (value) => {
    expect(safeHref(value)).toBeUndefined();
  });

  test('rejects values that are not strings', () => {
    [undefined, null, 42, true, {}, ['https://example.org']].forEach((value) => {
      expect(safeHref(value)).toBeUndefined();
    });
  });

  test('an HTML-entity spelling of the scheme stays a relative value: React does not decode entities in attributes', () => {
    // "&#106;avascript:" is not a scheme to the URL parser (it has "&#" in it), so a click resolves it as a path.
    expect(safeHref('&#106;avascript:alert(1)')).toBe('&#106;avascript:alert(1)');
    const a = document.createElement('a');
    a.setAttribute('href', '&#106;avascript:alert(1)');
    expect(new URL(a.href).origin).toBe(window.location.origin); // resolved as a path of the page, not as a script URL
  });
});

describe('safeMediaSrc (media: relative, http, https)', () => {
  test.each([
    '/api/public/assets/foto.png',
    'bilder/foto.png',
    '//cdn.example.org/foto.png',
    'http://example.org/foto.png',
    'https://images.unsplash.com/photo-1?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80',
  ])('keeps %j as written', (value) => {
    expect(safeMediaSrc(value)).toBe(value);
  });

  test.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    ' \tjavascript:alert(1)',
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
    'data:text/html,<script>alert(1)</script>',
    'blob:https://example.org/3f2a',
    'file:///C:/Windows/win.ini',
    'mailto:hallo@example.org',
    'tel:+4930123456',
    '',
    '\u0000/foto.png',
  ])('rejects %j', (value) => {
    expect(safeMediaSrc(value)).toBeUndefined();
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
