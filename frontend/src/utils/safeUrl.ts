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
//
// The backend applies the same rules when a value is written (UrlSafety.java); both are tested against the
// same table of cases, keep them in step.

export type UrlContext = 'link' | 'media';

const ALLOWED_SCHEMES: Record<UrlContext, readonly string[]> = {
  link: ['http:', 'https:', 'mailto:', 'tel:'],
  media: ['http:', 'https:'],
};

const MAX_LENGTH = 2048;

// Characters that have no business in a URL and are used to disguise one: C0/C1 controls (a tab or newline inside
// "java<TAB>script:" is dropped by the browser's URL parser, so the scheme still counts), the backslash (read as
// "/"), and invisible or bidirectional characters that make a URL look like something else.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u001f\u007f-\u009f\\\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;

// Only used to resolve relative values with the browser's own URL parser, so the scheme that comes out is the
// one a click would navigate to. Never rendered.
const PLACEHOLDER_BASE = 'https://placeholder.invalid/';

/** The value to render, or undefined when it is empty, not a string, or not allowed in this context. */
export function safeUrl(value: unknown, context: UrlContext): string | undefined {
  if (typeof value !== 'string') return undefined;
  const url = value.trim();
  if (!url || url.length > MAX_LENGTH || FORBIDDEN.test(url)) return undefined;
  try {
    return ALLOWED_SCHEMES[context].includes(new URL(url, PLACEHOLDER_BASE).protocol) ? url : undefined;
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
  if (typeof address !== 'string') return undefined;
  const to = address.trim();
  if (!MAIL_ADDRESS.test(to) || FORBIDDEN.test(to)) return undefined;
  const query = typeof subject === 'string' && subject.trim() ? `?subject=${encodeURIComponent(subject.trim())}` : '';
  return `mailto:${to}${query}`;
}

/** True for an in-page anchor that is also a valid id selector (`#contact`), the only links the site scrolls to itself. */
export const isHashLink = (href: unknown): href is string => typeof href === 'string' && /^#[A-Za-z_][\w-]*$/.test(href);
