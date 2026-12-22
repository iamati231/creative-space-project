import fs from 'fs';
import path from 'path';

// A guard for the places where a URL ends up in the page (#XSS): every href, src, CSS url() and redirect in the
// source has to go through utils/safeUrl, or be listed below with the reason it cannot be reached by stored content.
// A new section that renders `href={content.link}` fails here, with the file and line.

const SRC = path.resolve(__dirname, '..');

const SAFE_CALL = /\b(safeHref|safeMediaSrc|safeMailto|safeCssUrl)\(/;
const ATTRIBUTES = ['href', 'src', 'srcSet', 'poster', 'action', 'formAction', 'data'];
// Not an attribute: an assignment that navigates or loads, or a script that opens a window.
const IMPERATIVE = /\.(href|src)\s*=(?!=)|\b(window|document)\.location\s*=(?!=)|\blocation\.(assign|replace)\(|\bwindow\.open\(|\.setAttribute\(\s*['"](href|src)['"]/;
const RAW_CSS_URL = /\burl\(/;

const EXEMPT: Array<{ file: string; needle: string; why: string }> = [
  { file: 'utils/safeUrl.ts', needle: 'url("', why: 'the validator builds the quoted url() itself, from a value it has checked' },
  { file: 'components/Header.tsx', needle: "'/flags/en.svg'", why: 'two constant paths' },
  { file: 'components/ResponsiveImage.tsx', needle: 'srcSet={srcSet}', why: 'an <img srcset> is only fetched as an image, and no call site passes one' },
  { file: 'context/AuthContext.js', needle: "window.location.href = '/admin/login'", why: 'a constant path' },
  { file: 'components/admin/ContactInbox.tsx', needle: 'a.href = url', why: 'an object URL the page made itself (createObjectURL), for the download' },
  { file: 'context/ThemeContext.js', needle: 'link.href = url', why: 'rel=icon is fetched as an image; the value is resolveAssetUrl(...), which only yields http(s)' },
  { file: 'utils/themePalette.ts', needle: 'link.href = `https://fonts.googleapis.com/', why: 'a fixed host, the family name is encoded' },
  { file: 'context/SettingsContext.js', needle: "canonical.setAttribute('href', url)", why: 'rel=canonical is never followed by the browser' },
  { file: 'components/admin/PageEditor.tsx', needle: 'window.open(safeHref(`/${target}?preview=true`)', why: 'relative preview URL built from a backend slug, wrapped in safeHref' },
];

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__snapshots__' ? [] : sources(full);
    return /\.(tsx?|jsx?)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name) ? [full] : [];
  });
}

/**
 * `name={expression}` on a DOM element, with balanced braces so `${...}` inside a template string does not end it early.
 * A prop of a component (`<ResponsiveImage src={...}>`) is not a sink: the component's own `<img src>` is checked in its file.
 */
function attributeExpressions(text: string) {
  const found: Array<{ expr: string; line: number }> = [];
  const open = new RegExp(`\\b(${ATTRIBUTES.join('|')})=\\{`, 'g');
  let match = open.exec(text);
  while (match) {
    let depth = 1;
    let i = open.lastIndex;
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth += 1;
      else if (text[i] === '}') depth -= 1;
      i += 1;
    }
    const tag = /^<([A-Za-z][\w.]*)/.exec(text.slice(text.lastIndexOf('<', match.index)))?.[1] ?? '';
    if (!/^[A-Z]/.test(tag)) {
      found.push({ expr: text.slice(match.index, i).trim(), line: text.slice(0, match.index).split('\n').length });
    }
    match = open.exec(text);
  }
  return found;
}

/** What in this file puts a URL into the page without going through safeUrl. */
function unguarded(file: string, text: string): string[] {
  const exempt = (snippet: string) => EXEMPT.some((e) => file.endsWith(e.file) && snippet.includes(e.needle));
  const problems: string[] = [];

  for (const { expr, line } of attributeExpressions(text)) {
    const constant = /^\w+=\{\s*(['"][^'"$]*['"]|`[^`$]*`)\s*\}$/.test(expr);
    if (!constant && !SAFE_CALL.test(expr) && !exempt(expr)) problems.push(`${file}:${line}  ${expr}`);
  }
  text.split('\n').forEach((raw, index) => {
    const code = raw.trim();
    if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
    if (IMPERATIVE.test(code) && !exempt(code)) problems.push(`${file}:${index + 1}  ${code}`);
    if (RAW_CSS_URL.test(code) && !SAFE_CALL.test(code) && !exempt(code)) problems.push(`${file}:${index + 1}  ${code}`);
  });
  return problems;
}

describe('every URL that reaches the page goes through safeUrl', () => {
  test('no href, src, CSS url() or redirect in the source is built from unvalidated data', () => {
    const problems = sources(SRC).flatMap((full) =>
      unguarded(path.relative(SRC, full).replace(/\\/g, '/'), fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n')),
    );
    expect(problems).toEqual([]);
  });

  test('the guard recognises an unvalidated sink and a validated one', () => {
    expect(unguarded('x.tsx', '<a href={content.link}>x</a>')).toHaveLength(1);
    expect(unguarded('x.tsx', '<img src={`${base}/${post.image}`} />')).toHaveLength(1);
    expect(unguarded('x.tsx', "<div style={{ backgroundImage: `url(${slide.bg})` }} />")).toHaveLength(1);
    expect(unguarded('x.tsx', 'window.location.href = target;')).toHaveLength(1);
    expect(unguarded('x.tsx', "el.setAttribute('href', value);")).toHaveLength(1);
    expect(unguarded('x.tsx', '<a href={safeHref(content.link)}>x</a>')).toEqual([]);
    expect(unguarded('x.tsx', '<img src={safeMediaSrc(`${base}/${post.image}`)} />')).toEqual([]);
    expect(unguarded('x.tsx', '<div style={{ backgroundImage: safeCssUrl(slide.bg) }} />')).toEqual([]);
    expect(unguarded('x.tsx', "<img src={'/flags/de.svg'} />")).toEqual([]);
    expect(unguarded('x.tsx', '<ResponsiveImage src={post.image} alt="x" />')).toEqual([]); // a prop, checked where the <img> is built
    expect(unguarded('x.tsx', 'const location = useLocation();')).toEqual([]);
    expect(unguarded('x.tsx', "if (link.href === '#blog') return;")).toEqual([]);
  });

  test('every exemption still matches a line in its file (a stale entry would hide a new sink)', () => {
    for (const { file, needle } of EXEMPT) {
      const text = fs.readFileSync(path.join(SRC, file), 'utf8');
      expect(text).toContain(needle);
    }
  });
});
