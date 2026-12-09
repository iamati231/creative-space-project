import type { Frame, Page } from '@playwright/test';

// Shared by url-safety.spec.ts (the live site) and url-safety-admin.spec.ts (the live preview and the admin API).

export const TRACKER_HOST = 'tracker.invalid';
export const hostileScript = (tag: string) => `javascript:void(window.__xss=${JSON.stringify(tag)})`;

export type Content = Record<string, string>;

/** Edits one JSON-valued content key in place. */
function edit(content: Content, key: string, change: (value: any) => void) {
  const value = JSON.parse(content[key]);
  change(value);
  content[key] = JSON.stringify(value);
}

/** Every URL field the site renders, with a value a browser would run or fetch from the wrong place. */
export function withHostileContent(content: Content): Content {
  const out = { ...content };
  edit(out, 'content.hero.buttons', (v) => {
    v.primary.href = hostileScript('hero-primary');
    v.secondary.href = `  JaVa\tScRiPt:void(window.__xss="hero-secondary")`;
  });
  edit(out, 'content.header.navLinks', (v) => { v[1].href = hostileScript('header-nav'); });
  edit(out, 'content.footer.navLinks', (v) => { v[0].href = 'data:text/html,<script>window.__xss="footer-nav"</script>'; });
  edit(out, 'content.contact.socials', (v) => { v[0].href = 'vbscript:msgbox(1)'; });
  edit(out, 'content.footer.socials', (v) => { v[0].href = hostileScript('footer-social'); });
  edit(out, 'content.about.button', (v) => { v.href = hostileScript('about-button'); });
  edit(out, 'content.about.image', (v) => { v.src = hostileScript('about-image'); });
  edit(out, 'content.portfolio.slides', (v) => { v[0].bg = `https://example.invalid/a.png), url(https://${TRACKER_HOST}/pixel.png`; });
  edit(out, 'content.blog.posts', (v) => { v[0].image = hostileScript('blog-image'); });
  edit(out, 'content.page.blockOrder', (v) => { v.push({ id: 'e2e-cards', enabled: true }, { id: 'e2e-text', enabled: true }); });
  out['content.page.customSections'] = JSON.stringify([
    { id: 'e2e-cards', title: 'E2E Karten', template: 'cards', cards: [{ title: 'Karte', text: 'Text', image: hostileScript('card-image') }] },
    { id: 'e2e-text', title: 'E2E Text', template: 'text', text: 'Text', button: { label: 'E2E Los', href: hostileScript('custom-button') } },
  ]);
  return out;
}

/** What a careful editor may store: relative, anchor, https, mailto and tel links, and https and relative images. */
export function withValidContent(content: Content): Content {
  const out = { ...content };
  edit(out, 'content.hero.buttons', (v) => {
    v.primary.href = 'https://example.org/start?a=1&b=2#top';
    v.secondary.href = '/impressum';
  });
  edit(out, 'content.header.navLinks', (v) => { v[1].href = 'mailto:hallo@example.org?subject=Hallo'; });
  edit(out, 'content.footer.navLinks', (v) => { v[0].href = 'tel:+4930123456'; });
  edit(out, 'content.about.image', (v) => { v.src = '/api/public/assets/e2e-team.png'; });
  edit(out, 'content.portfolio.slides', (v) => { v[0].bg = 'https://example.org/slide.png'; });
  return out;
}

/** The public content, with the changes of `change` applied to the real response. */
export async function serveContent(page: Page, change: (content: Content) => Content) {
  await page.route(/\/api\/public\/content(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, data: change(body.data) } });
  });
}

/**
 * A runnable URL in an element's attributes, or in a style attribute's url() tokens, or a url() that points at the
 * tracker. A url() token is read as the browser reads it: a quoted string is one token however many brackets and
 * quotes-of-the-other-kind it holds, so a value that stayed inside its quotes is one token with one address. A value that
 * broke out of them shows up as a second token. Runs inside the page or the frame.
 */
export function findDangerousUrls(trackerHost: string): string[] {
  // Browsers drop tabs, newlines and other controls inside a scheme: compare what they would see.
  const seen = (value: string) => value.replace(/[\u0000-\u0020\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '');
  const dangerous = /^(javascript|vbscript|file|blob):|^data:(text\/html|image\/svg)/i;
  const urlAttributes = ['href', 'src', 'srcset', 'action', 'formaction', 'poster', 'data', 'xlink:href'];
  const found: string[] = [];
  document.querySelectorAll('*').forEach((element) => {
    for (const name of urlAttributes) {
      const value = element.getAttribute(name);
      if (value && dangerous.test(seen(value))) found.push(`${element.tagName.toLowerCase()}[${name}]=${value.slice(0, 80)}`);
    }
    const style = element.getAttribute('style') || '';
    for (const token of style.matchAll(/url\(\s*("[^"]*"|'[^']*'|[^)"']*)\s*\)/gi)) {
      const address = token[1].replace(/^["']|["']$/g, '');
      let host = '';
      try {
        host = new URL(address, document.baseURI).hostname;
      } catch (e) {
        // not a URL the browser can fetch
      }
      if (dangerous.test(seen(address)) || host === trackerHost) found.push(`${element.tagName.toLowerCase()}[style]=${style.slice(0, 120)}`);
    }
  });
  return found;
}

export async function useLanguage(page: Page, language: 'de' | 'en') {
  await page.addInitScript((lng) => localStorage.setItem('i18nextLng', lng), language);
}

/**
 * Requests whose HOST is the tracker. The contained background value still names the tracker, as text inside the path of
 * the one request it makes (to example.invalid): only a request to the tracker's own host means the value broke out.
 */
export function trackRequestsToTheTracker(page: Page): string[] {
  const hits: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname === TRACKER_HOST) hits.push(request.url());
  });
  return hits;
}

/** Clicks what a visitor would click on a link that has been made inert, and reports whether script ran. */
export async function clickTheHostileLinks(page: Page | Frame, labels: string[]) {
  for (const label of labels) {
    await page.getByText(label, { exact: true }).first().click();
  }
}
