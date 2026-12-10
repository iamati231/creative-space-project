// The one place that decides which URLs the site puts into an element: href, src and CSS url().
//
// The values come from stored, admin-editable data (settings, translations, pages), so they cannot be trusted
// at render time: React 18 only warns about `javascript:` URLs in development, and the site sends no
// Content-Security-Policy, so a stored `javascript:` href runs in the site's origin when it is clicked.
//
// An allowlist by usage context, not a blocklist of bad schemes:
//   link  - relative URLs, #anchors, http, https, mailto, tel
//   media - relative URLs, http, https           (images, CSS backgrounds)
// Anything else (javascript:, data:, vbscript:, file:, blob:, ...) gives `undefined`, and the element is
// rendered without the attribute. Existing stored values are never rewritten: they are only not rendered.
// http stays allowed for compatibility with existing content; https is preferred.
//
// The order matters. First the whole value is searched for control characters, a backslash and invisible
// characters: a browser drops a tab or newline inside "java<TAB>script:" and still sees the script scheme, so such
// a value is not cleaned up but refused, and that includes one around the URL. Only then are the normal spaces
// around the URL removed. Then the scheme is checked, and for http, https and protocol-relative URLs the address:
// a host name, an IPv4 address or an IPv6 address in brackets, and a port that is a number up to 65535.
//
// The backend applies the same rules when a value is written (UrlSafety.java). Both are tested against the
// same cases, shared/url-safety-vectors.json: add a case there, and keep the two in step.

export type UrlContext = 'link' | 'media';

const ALLOWED_SCHEMES: Record<UrlContext, readonly string[]> = {
  link: ['http', 'https', 'mailto', 'tel'],
  media: ['http', 'https'],
};

const MAX_LENGTH = 2048;

// Characters that have no business in a URL and are used to disguise one, as ranges of code points: the C0 and C1
// controls, the backslash (read as "/"), every space and separator but the normal space, and invisible,
// zero-width, bidirectional and tag characters. The same list is in shared/url-safety-vectors.json and in the
// backend, and both test suites check their code against it.
const FORBIDDEN: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x001f], [0x005c, 0x005c], [0x007f, 0x009f], [0x00a0, 0x00a0], [0x00ad, 0x00ad], [0x034f, 0x034f],
  [0x061c, 0x061c], [0x115f, 0x1160], [0x1680, 0x1680], [0x17b4, 0x17b5], [0x180b, 0x180f], [0x2000, 0x200f],
  [0x2028, 0x202f], [0x205f, 0x206f], [0x3000, 0x3000], [0x3164, 0x3164], [0xfe00, 0xfe0f], [0xfeff, 0xfeff],
  [0xffa0, 0xffa0], [0xfff9, 0xfffc], [0xe0000, 0xe007f],
];

// Counts code points, not UTF-16 units: a surrogate pair is one character. (No regex with the `u` flag: the
// build targets ES5.)
function hasForbiddenCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const codePoint = text.codePointAt(i) as number;
    if (codePoint > 0xffff) i++;
    if (FORBIDDEN.some(([from, to]) => codePoint >= from && codePoint <= to)) return true;
  }
  return false;
}

// Only the normal space is removed: any other white space is a character that was refused before.
function withoutSurroundingSpaces(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && text.charCodeAt(start) === 0x20) start++;
  while (end > start && text.charCodeAt(end - 1) === 0x20) end--;
  return text.slice(start, end);
}

const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/;
const HEX_GROUP = /^[0-9A-Fa-f]{1,4}$/;
const IPV4_PART = /^(0|[1-9][0-9]{0,2})$/;
// A last label that a parser reads as a number: the name is then an IPv4 address, or no address at all.
const NUMERIC_LABEL = /^([0-9]+|0[xX][0-9A-Fa-f]*)$/;
// The dots of East Asian text (ideographic, fullwidth, halfwidth): a browser reads them as dots in a host name.
const EAST_ASIAN_DOTS = [0x3002, 0xff0e, 0xff61];

// Four decimal numbers up to 255, without leading zeros (a leading zero reads as octal in some parsers).
function isIpv4(text: string): boolean {
  const parts = text.split('.');
  return parts.length === 4 && parts.every((part) => IPV4_PART.test(part) && Number(part) <= 255);
}

// Groups of 1-4 hex digits: eight of them, or fewer around one "::"; the last 32 bits may be an IPv4 address.
function isIpv6(text: string): boolean {
  if (!text) return false;
  const gap = text.indexOf('::');
  if (gap >= 0 && text.indexOf('::', gap + 1) >= 0) return false;
  const head = gap < 0 ? text : text.slice(0, gap);
  const tail = gap < 0 ? '' : text.slice(gap + 2);
  const tokens = [...(head ? head.split(':') : []), ...(tail ? tail.split(':') : [])];
  let groups = 0;
  for (let i = 0; i < tokens.length; i++) {
    const endOfAddress = i === tokens.length - 1 && (gap < 0 || tail !== '');
    if (endOfAddress && tokens[i].includes('.')) {
      if (!isIpv4(tokens[i])) return false;
      groups += 2;
    } else if (HEX_GROUP.test(tokens[i])) {
      groups += 1;
    } else {
      return false;
    }
  }
  return gap < 0 ? groups === 8 : groups <= 7;
}

// A name of dot-separated labels (letters, digits, hyphen, underscore, any non-ASCII letter), checked the way the
// browser reads it: after Unicode normalisation, so a fullwidth slash or at sign cannot hide, and a name that ends
// in a number has to be a full IPv4 address (no octal, hex or single-number forms).
function isHostName(host: string): boolean {
  const normalized = host.normalize('NFKC');
  let name = '';
  for (let i = 0; i < normalized.length; i++) {
    name += EAST_ASIAN_DOTS.includes(normalized.charCodeAt(i)) ? '.' : normalized.charAt(i);
  }
  if (name.endsWith('.')) name = name.slice(0, -1);
  if (!name || name.length > 253) return false;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    const allowed = c >= 0x80 || (c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39) || c === 0x2d || c === 0x5f || c === 0x2e;
    if (!allowed) return false;
  }
  const labels = name.split('.');
  if (labels.some((label) => label === '')) return false;
  return !NUMERIC_LABEL.test(labels[labels.length - 1]) || isIpv4(name);
}

// Nothing, or digits up to 65535.
function isPort(port: string): boolean {
  if (!/^[0-9]*$/.test(port)) return false;
  const digits = port.replace(/^0+/, '');
  return digits.length <= 5 && (digits === '' || Number(digits) <= 65535);
}

// The address after "http:" or "//": a browser ignores extra slashes there.
function hasValidAddress(url: string, from: number): boolean {
  let start = from;
  while (url.charAt(start) === '/') start++;
  let end = start;
  while (end < url.length && '/?#'.indexOf(url.charAt(end)) < 0) end++;
  const authority = url.slice(start, end);
  const hostAndPort = authority.slice(authority.lastIndexOf('@') + 1); // the last @ ends the credentials
  if (!hostAndPort) return false;
  let port: string | undefined;
  if (hostAndPort.charAt(0) === '[') {
    const close = hostAndPort.indexOf(']');
    if (close < 0 || !isIpv6(hostAndPort.slice(1, close))) return false;
    const rest = hostAndPort.slice(close + 1);
    if (rest && rest.charAt(0) !== ':') return false;
    port = rest ? rest.slice(1) : undefined;
  } else {
    const colon = hostAndPort.indexOf(':');
    if (!isHostName(colon < 0 ? hostAndPort : hostAndPort.slice(0, colon))) return false;
    port = colon < 0 ? undefined : hostAndPort.slice(colon + 1);
  }
  return port === undefined || isPort(port);
}

// Only used to resolve relative values with the browser's own URL parser, so the scheme that comes out is the
// one a click would navigate to. Never rendered.
const PLACEHOLDER_BASE = 'https://placeholder.invalid/';

/** The value to render, or undefined when it is empty, not a string, or not allowed in this context. */
export function safeUrl(value: unknown, context: UrlContext): string | undefined {
  if (typeof value !== 'string' || hasForbiddenCharacter(value)) return undefined;
  const url = withoutSurroundingSpaces(value);
  if (!url || url.length > MAX_LENGTH) return undefined;
  const scheme = SCHEME.exec(url);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (!ALLOWED_SCHEMES[context].includes(name)) return undefined;
    if ((name === 'http' || name === 'https') && !hasValidAddress(url, scheme[0].length)) return undefined;
  } else if (url.startsWith('//') && !hasValidAddress(url, 0)) {
    return undefined;
  }
  try {
    // The browser's own reading as well: what it navigates to must be a scheme of this context.
    return ALLOWED_SCHEMES[context].includes(new URL(url, PLACEHOLDER_BASE).protocol.slice(0, -1)) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** For `<a href>`. */
export const safeHref = (value: unknown): string | undefined => safeUrl(value, 'link');

/** For `<img src>` and other media. */
export const safeMediaSrc = (value: unknown): string | undefined => safeUrl(value, 'media');

/** For `background-image`: a quoted `url("...")`, so a value cannot close the function and add more layers. */
export function safeCssUrl(value: unknown): string | undefined {
  const src = safeMediaSrc(value);
  return src && `url("${src.replace(/"/g, '%22')}")`;
}

// An address that cannot start a query part (?, &) or a fragment (#) of the mailto URL.
const MAIL_ADDRESS = /^[^\s@?&#<>"\\]+@[^\s@?&#<>"\\]+$/;

/** A `mailto:` link for an address that comes from visitors (the contact form), with an encoded subject. */
export function safeMailto(address: unknown, subject?: unknown): string | undefined {
  if (typeof address !== 'string' || hasForbiddenCharacter(address)) return undefined;
  const to = withoutSurroundingSpaces(address);
  if (!MAIL_ADDRESS.test(to)) return undefined;
  const query = typeof subject === 'string' && subject.trim() ? `?subject=${encodeURIComponent(subject.trim())}` : '';
  return `mailto:${to}${query}`;
}

/** True for an in-page anchor that is also a valid id selector (`#contact`), the only links the site scrolls to itself. */
export const isHashLink = (href: unknown): href is string => typeof href === 'string' && /^#[A-Za-z_][\w-]*$/.test(href);
