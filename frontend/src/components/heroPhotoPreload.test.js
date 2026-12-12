import fs from 'fs';
import path from 'path';
import { findRuleBody } from '../utils/cssRules';

// The photo of the default hero is the CSS background of `.hero`: the browser finds it only after the bundle has run and the API has
// answered. nginx sends it ahead, in the Link header of the home document: a preload, of an image, with a high priority, of that very
// photo, and on no other page (a page without a hero would pay for a photo it never draws):
//   location = / { add_header Link "<PHOTO>; rel=preload; as=image; fetchpriority=high"; try_files /index.html =404; }
// e2e/hero-photo-preload.spec.ts holds what a browser does with the header; this holds who sets it and what it says.

const FRONTEND = path.resolve(__dirname, '../..');
// Without comments (a header that is commented out is none). CRLF or LF: a checkout on Windows has the first, the CI the second.
const conf = fs.readFileSync(path.join(FRONTEND, 'nginx.conf'), 'utf8').replace(/^\s*#.*$/gm, '');
const css = fs.readFileSync(path.join(FRONTEND, 'src', 'App.css'), 'utf8');

// shortcut: no block inside a location (an `if`): its body would end at the first }. Upgrade when nginx.conf has one.
const locations = [...conf.matchAll(/location\s+([^{]+?)\s*\{([^}]*)\}/g)].map(([, name, body]) => ({ name: name.replace(/\s+/g, ' '), body }));
const home = locations.find((location) => location.name === '= /') || { name: '= /', body: '' }; // missing: the first test says so
const HEADER = /add_header\s+Link\s+(["'])(.*?)\1(?:\s+always)?\s*;/i;

const photoOfTheHero = () => {
  const found = /url\(\s*(['"]?)([^'")]+)\1\s*\)/.exec(findRuleBody(css, '.hero') || '');
  if (!found) throw new Error('the .hero rule has no url(): where is its photo?');
  return found[2];
};

const linkOfTheHome = () => {
  const header = HEADER.exec(home.body);
  if (!header) throw new Error('location = / has no add_header Link');
  const parts = /^<([^>]*)>\s*;\s*(.*)$/.exec(header[2].trim());
  if (!parts) throw new Error(`not a Link header: ${header[2]}`);
  return { address: parts[1], params: parts[2].replace(/"/g, '').split(/\s*;\s*/) };
};

describe('the Link header that preloads the photo of the default hero', () => {
  it('is read: the locations, the home location and the photo (a check that reads nothing proves nothing)', () => {
    expect(locations.map((location) => location.name)).toEqual(expect.arrayContaining(['= /', '/']));
    expect(photoOfTheHero()).toMatch(/^https:\/\/images\.unsplash\.com\//);
  });

  it('is in location = /, the home page, and nowhere else: not in another location, not in the server', () => {
    expect(HEADER.test(home.body)).toBe(true);
    expect(locations.filter((l) => l !== home && /add_header\s+Link\b/i.test(l.body)).map((l) => l.name)).toEqual([]);
    // One header in the whole file, and it is the home page's: one in the server would be sent with every page that has no add_header of its own.
    expect(conf.match(/add_header\s+Link\b/gi)).toHaveLength(1);
  });

  it('names the photo of the .hero rule, and no other', () => {
    expect(linkOfTheHome().address).toBe(photoOfTheHero());
  });

  it('asks for a preload of an image with a high priority', () => {
    expect(linkOfTheHome().params).toEqual(expect.arrayContaining(['rel=preload', 'as=image', 'fetchpriority=high']));
  });

  it('does not take the headers of the server away from the home page: add_header is not inherited by a location that has its own', () => {
    const names = (text) => [...text.matchAll(/add_header\s+(\S+)/gi)].map(([, name]) => name.toLowerCase());
    const ofTheServer = names(conf.replace(/location\s+[^{]+\{[^}]*\}/g, ''));
    expect(names(home.body)).toEqual(expect.arrayContaining(ofTheServer));
  });
});
