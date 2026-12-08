const fs = require('fs');
const path = require('path');

// Walk src/**/*.css without adding a glob dependency.
function findCssFiles(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(findCssFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      results.push(full);
    }
  }
  return results;
}

// Split a stylesheet into { selector, body } rules. @media/@supports etc. are
// recursed into so their nested rules are scoped independently, instead of being
// flattened into one body where an unrelated sibling selector's declarations
// could be mistaken for the indicator of the rule actually being checked.
function parseRules(css) {
  const rules = [];
  let depth = 0;
  let selectorStart = 0;
  let braceStart = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '{') {
      if (depth === 0) braceStart = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const selector = css.slice(selectorStart, braceStart).trim();
        const body = css.slice(braceStart + 1, i);
        if (selector.startsWith('@')) {
          rules.push(...parseRules(body));
        } else {
          rules.push({ selector, body });
        }
        selectorStart = i + 1;
      }
    }
  }
  return rules;
}

// Strip a trailing interactive pseudo-class so ".btn:focus" and ".btn:hover" both
// resolve to the same base selector ".btn" for matching purposes.
function baseSelector(selector) {
  return selector
    .split(',')
    .map((s) => s.trim().replace(/:(focus(-visible|-within)?|hover|active)\b/g, ''))
    .join(',');
}

function hasReplacementIndicator(body) {
  const border = body.match(/border-color\s*:\s*([^;]+)/i);
  if (border && !/^transparent\b/i.test(border[1].trim())) return true;
  const shadow = body.match(/box-shadow\s*:\s*([^;]+)/i);
  if (shadow && !/^none\b/i.test(shadow[1].trim())) return true;
  return false;
}

describe('parseRules/hasReplacementIndicator helpers', () => {
  test('parseRules scopes nested @media rules independently instead of flattening them', () => {
    const rules = parseRules('@media (max-width: 768px) { .a { outline: none; } .b { border-color: red; } }');
    expect(rules).toEqual([
      { selector: '.a', body: ' outline: none; ' },
      { selector: '.b', body: ' border-color: red; ' },
    ]);
  });

  test('hasReplacementIndicator rejects a transparent border-color and a none box-shadow', () => {
    expect(hasReplacementIndicator('border-color: transparent;')).toBe(false);
    expect(hasReplacementIndicator('box-shadow: none;')).toBe(false);
    expect(hasReplacementIndicator('border-color: #ff0000;')).toBe(true);
    expect(hasReplacementIndicator('box-shadow: 0 0 0 2px blue;')).toBe(true);
  });

  test('outline:0px is detected the same as outline:none', () => {
    expect(/outline\s*:\s*(none|0(?:px)?)\b/i.test('outline: 0px;')).toBe(true);
    expect(/outline\s*:\s*(none|0(?:px)?)\b/i.test('outline: none;')).toBe(true);
    expect(/outline\s*:\s*(none|0(?:px)?)\b/i.test('outline: 0;')).toBe(true);
  });
});

describe('outline:none always has a replacement focus indicator', () => {
  const srcDir = path.join(__dirname, '..');
  const cssFiles = findCssFiles(srcDir);

  it('found CSS files to check (sanity check the walker itself works)', () => {
    expect(cssFiles.length).toBeGreaterThan(5);
  });

  cssFiles.forEach((file) => {
    const relative = path.relative(srcDir, file);
    test(`${relative}: any outline:none/0 rule has a border-color/box-shadow replacement (same rule, or a sibling :focus rule on the same selector)`, () => {
      const css = fs.readFileSync(file, 'utf8');
      const rules = parseRules(css);

      const violations = rules.filter((rule) => {
        if (!/outline\s*:\s*(none|0(?:px)?)\b/i.test(rule.body)) return false;
        if (hasReplacementIndicator(rule.body)) return false;

        // Look for a sibling rule (e.g. the :focus variant of the same selector)
        // that supplies the replacement indicator instead.
        const base = baseSelector(rule.selector);
        const siblingHasReplacement = rules.some(
          (other) => other !== rule && baseSelector(other.selector) === base && hasReplacementIndicator(other.body)
        );
        if (siblingHasReplacement) return false;

        // Or an ancestor wrapper using :focus-within to show the indicator
        // instead of the inner control itself (e.g. ".search:focus-within { border-color }"
        // paired with ".search input { outline: none }").
        const ancestor = base
          .split(',')
          .map((s) => s.trim().split(/\s+/).slice(0, -1).join(' '))
          .filter(Boolean)
          .join(',');
        const ancestorHasFocusWithin = ancestor && rules.some(
          (other) =>
            /:focus-within\b/.test(other.selector) &&
            baseSelector(other.selector) === ancestor &&
            hasReplacementIndicator(other.body)
        );
        return !ancestorHasFocusWithin;
      });

      expect(violations.map((v) => v.selector)).toEqual([]);
    });
  });
});
