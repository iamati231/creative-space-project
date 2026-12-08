// Shared by outlineFocus.test.js and App.buttons.test.js so both stop hand-rolling
// their own CSS rule parser/lookup.

// Split a stylesheet into { selector, body } rules. @media/@supports etc. are recursed
// into so their nested rules are scoped independently, instead of being flattened into
// one body where an unrelated sibling selector's declarations could be mistaken for the
// indicator of the rule actually being checked.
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
        // Strip any comment block preceding the selector (e.g. a section-header
        // comment right above a rule) - it's whitespace-adjacent text, not part
        // of the selector itself.
        const selector = css.slice(selectorStart, braceStart).replace(/\/\*[\s\S]*?\*\//g, '').trim();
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

function normalizeSelector(selector) {
  return selector.split(',').map((part) => part.trim()).join(',');
}

// Finds the first top-level rule whose selector exactly matches (ignoring whitespace
// around commas in a multi-part selector), and returns its body, or null.
function findRuleBody(css, selector) {
  const target = normalizeSelector(selector);
  const rule = parseRules(css).find((r) => normalizeSelector(r.selector) === target);
  return rule ? rule.body : null;
}

module.exports = { parseRules, findRuleBody };
