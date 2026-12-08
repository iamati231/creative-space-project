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

// Split a stylesheet into { selector, body } rules (top-level only; @media etc.
// are captured whole with their selector-ish header, which is fine for this check).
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
        rules.push({
          selector: css.slice(selectorStart, braceStart).trim(),
          body: css.slice(braceStart + 1, i),
        });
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
  return /border-color\s*:/i.test(body) || /box-shadow\s*:/i.test(body);
}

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
        if (!/outline\s*:\s*(none|0)\b/i.test(rule.body)) return false;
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
