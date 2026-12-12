export function tryParseJson(value) {
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

// Heuristic: the admin textareas are plain text by default, so only values that
// are clearly meant to be a JSON array/object (leading [ or {) are required to parse.
// shortcut: a plain-text field that happens to start with { or [ would be misflagged;
// upgrade to real per-field type metadata from the backend if that ever occurs.
export function looksLikeJson(value) {
  return typeof value === 'string' && /^\s*[[{]/.test(value);
}

export function formatJsonIfPossible(value) {
  const parsed = tryParseJson(value);
  if (parsed && typeof parsed === 'object') {
    return JSON.stringify(parsed, null, 2);
  }
  return value;
}

export function normalizeValueForStorage(value) {
  const parsed = tryParseJson(value);
  if (parsed && typeof parsed === 'object') {
    return JSON.stringify(parsed);
  }
  return value;
}

export function collectStringLeaves(node, path = '') {
  const leaves = [];

  if (typeof node === 'string') {
    if (path) leaves.push({ path, value: node });
    return leaves;
  }

  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      const nextPath = path ? `${path}.${index}` : `${index}`;
      leaves.push(...collectStringLeaves(item, nextPath));
    });
    return leaves;
  }

  if (typeof node === 'object' && node !== null) {
    Object.keys(node).forEach((key) => {
      const value = node[key];
      const nextPath = path ? `${path}.${key}` : key;

      if (typeof value === 'string') {
        leaves.push({ path: nextPath, value });
      } else {
        leaves.push(...collectStringLeaves(value, nextPath));
      }
    });
  }

  return leaves;
}

export function setLeafValue(node, path, value) {
  const parts = path.split('.');
  let current = node;

  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    const index = Number(part);
    const key = Number.isInteger(index) && Array.isArray(current) ? index : part;
    current = current[key];
    if (current == null) return;
  }

  const last = parts[parts.length - 1];
  const lastIndex = Number(last);
  const lastKey = Number.isInteger(lastIndex) && Array.isArray(current) ? lastIndex : last;
  current[lastKey] = value;
}

export function applyNestedJsonTranslations(rawValue, rootKey, translations) {
  if (typeof rawValue !== 'string') return null;

  const parsed = tryParseJson(rawValue);
  if (!parsed || (!Array.isArray(parsed) && typeof parsed !== 'object')) {
    return null;
  }

  const cloned = JSON.parse(JSON.stringify(parsed));
  applyLeafTranslations(cloned, rootKey, translations, '');
  return JSON.stringify(cloned);
}

// Like applyNestedJsonTranslations, but also returns which full translation keys were applied.
export function applyNestedJsonTranslationsTracked(rawValue, rootKey, translations) {
  if (typeof rawValue !== 'string') return { json: null, translatedPaths: new Set() };

  const parsed = tryParseJson(rawValue);
  if (!parsed || (!Array.isArray(parsed) && typeof parsed !== 'object')) {
    return { json: null, translatedPaths: new Set() };
  }

  const cloned = JSON.parse(JSON.stringify(parsed));
  const translatedPaths = new Set();
  applyLeafTranslationsTracked(cloned, rootKey, translations, '', translatedPaths);
  return { json: JSON.stringify(cloned), translatedPaths };
}

function applyLeafTranslationsTracked(node, rootKey, translations, path, tracked) {
  if (typeof node === 'string') {
    const key = `${rootKey}.${path}`;
    if (typeof translations[key] === 'string') {
      tracked.add(key);
      return translations[key];
    }
    return node;
  }

  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      const nextPath = path ? `${path}.${index}` : `${index}`;
      const result = applyLeafTranslationsTracked(item, rootKey, translations, nextPath, tracked);
      if (typeof result === 'string') node[index] = result;
    });
    return node;
  }

  if (typeof node === 'object' && node !== null) {
    Object.keys(node).forEach((key) => {
      const value = node[key];
      const nextPath = path ? `${path}.${key}` : key;

      if (typeof value === 'string') {
        const translationKey = `${rootKey}.${nextPath}`;
        if (typeof translations[translationKey] === 'string') {
          tracked.add(translationKey);
          node[key] = translations[translationKey];
        }
      } else {
        const result = applyLeafTranslationsTracked(value, rootKey, translations, nextPath, tracked);
        if (typeof result === 'string') node[key] = result;
      }
    });
  }

  return node;
}

function applyLeafTranslations(node, rootKey, translations, path) {
  if (typeof node === 'string') {
    const translationKey = `${rootKey}.${path}`;
    if (typeof translations[translationKey] === 'string') {
      return translations[translationKey];
    }
    return node;
  }

  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      const nextPath = path ? `${path}.${index}` : `${index}`;
      const result = applyLeafTranslations(item, rootKey, translations, nextPath);
      if (typeof result === 'string') node[index] = result;
    });
    return node;
  }

  if (typeof node === 'object' && node !== null) {
    Object.keys(node).forEach((key) => {
      const value = node[key];
      const nextPath = path ? `${path}.${key}` : key;

      if (typeof value === 'string') {
        const translationKey = `${rootKey}.${nextPath}`;
        if (typeof translations[translationKey] === 'string') {
          node[key] = translations[translationKey];
        }
      } else {
        const result = applyLeafTranslations(value, rootKey, translations, nextPath);
        if (typeof result === 'string') {
          node[key] = result;
        }
      }
    });
  }

  return node;
}
