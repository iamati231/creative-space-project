const fs = require('fs');
const path = require('path');

/**
 * CSS reports no error for `var(--x)` when nobody defines `--x`: the whole declaration is dropped, so a background turns
 * transparent, a colour is inherited and a focus outline disappears (the blocks of #40 used `--color-primary`, which never
 * existed). So every name used without a fallback must have a default in a stylesheet.
 *
 * shortcut: names only, not scope: a name declared under any selector counts everywhere.
 */
const SRC = path.join(__dirname, '..');

const filesUnder = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
const files = filesUnder(SRC).filter((file) => /\.(css|[jt]sx?)$/.test(file) && !/\.test\./.test(file));
const read = (file) => fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const defined = new Set(
  files.filter((file) => file.endsWith('.css')).flatMap((file) => Array.from(read(file).matchAll(/(?:^|[{;])\s*(--[\w-]+)\s*:/g), (match) => match[1])),
);
const uses = files.flatMap((file) => Array.from(read(file).matchAll(/var\(\s*(--[\w-]+)\s*\)/g), (match) => ({ file: path.relative(SRC, file), name: match[1] })));

describe('custom properties', () => {
  it('has read the theme and the uses of it', () => {
    expect(defined.has('--primary-color')).toBe(true);
    expect(uses.length).toBeGreaterThan(200);
  });

  it('every var() without a fallback names a property that a stylesheet defines', () => {
    const unknown = uses.filter(({ name }) => !defined.has(name)).map(({ file, name }) => `${file}: ${name}`);
    expect(Array.from(new Set(unknown))).toEqual([]);
  });
});
