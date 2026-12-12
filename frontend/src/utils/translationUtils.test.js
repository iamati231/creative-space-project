import {
  applyNestedJsonTranslations,
  applyNestedJsonTranslationsTracked,
  collectStringLeaves,
  formatJsonIfPossible,
  looksLikeJson,
  normalizeValueForStorage,
  setLeafValue,
} from './translationUtils';

describe('translationUtils', () => {
  test('applyNestedJsonTranslations translates nested JSON object fields', () => {
    const raw = JSON.stringify([
      { title: 'Titel 1', subtitle: 'Untertitel 1', image: { alt: 'Alt 1' } },
    ]);

    const translated = applyNestedJsonTranslations(raw, 'content.portfolio.slides', {
      'content.portfolio.slides.0.title': 'Title 1',
      'content.portfolio.slides.0.subtitle': 'Subtitle 1',
      'content.portfolio.slides.0.image.alt': 'Alt EN 1',
    });

    const parsed = JSON.parse(translated);
    expect(parsed[0].title).toBe('Title 1');
    expect(parsed[0].subtitle).toBe('Subtitle 1');
    expect(parsed[0].image.alt).toBe('Alt EN 1');
  });

  test('applyNestedJsonTranslations translates arrays of strings (e.g. about.paragraphs)', () => {
    const raw = JSON.stringify([
      'Wir sind ein kreatives Team.',
      'Wir bauen digitale Produkte.',
    ]);

    const translated = applyNestedJsonTranslations(raw, 'content.about.paragraphs', {
      'content.about.paragraphs.0': 'We are a creative team.',
      'content.about.paragraphs.1': 'We build digital products.',
    });

    const parsed = JSON.parse(translated);
    expect(parsed).toEqual([
      'We are a creative team.',
      'We build digital products.',
    ]);
  });

  test('collectStringLeaves returns paths for nested objects and string arrays', () => {
    const leaves = collectStringLeaves({
      title: 'A',
      slides: [{ subtitle: 'B' }],
      paragraphs: ['P1', 'P2'],
    });

    expect(leaves).toEqual(
      expect.arrayContaining([
        { path: 'title', value: 'A' },
        { path: 'slides.0.subtitle', value: 'B' },
        { path: 'paragraphs.0', value: 'P1' },
        { path: 'paragraphs.1', value: 'P2' },
      ]),
    );
  });

  test('setLeafValue sets nested path', () => {
    const obj = [{ image: { alt: 'old' } }];
    setLeafValue(obj, '0.image.alt', 'new');
    expect(obj[0].image.alt).toBe('new');
  });

  test('JSON format and storage normalization', () => {
    const pretty = formatJsonIfPossible('{"a":1}');
    expect(pretty).toBe('{\n  "a": 1\n}');
    expect(normalizeValueForStorage(pretty)).toBe('{"a":1}');
  });

  test('looksLikeJson flags array/object-shaped text but not plain strings', () => {
    expect(looksLikeJson('[1, 2,]')).toBe(true);
    expect(looksLikeJson('{"a": 1,}')).toBe(true);
    expect(looksLikeJson('Hallo Welt')).toBe(false);
    expect(looksLikeJson('')).toBe(false);
  });
});

describe('applyNestedJsonTranslationsTracked', () => {
  test('returns translated json and the set of paths that were applied', () => {
    const raw = JSON.stringify([{ label: 'Start', href: '#hero' }, { label: 'Über uns', href: '#about' }]);
    const { json, translatedPaths } = applyNestedJsonTranslationsTracked(raw, 'content.header.navLinks', {
      'content.header.navLinks.0.label': 'Home',
    });
    const parsed = JSON.parse(json);
    expect(parsed[0].label).toBe('Home');
    expect(parsed[1].label).toBe('Über uns'); // not translated
    expect(translatedPaths.has('content.header.navLinks.0.label')).toBe(true);
    expect(translatedPaths.has('content.header.navLinks.1.label')).toBe(false);
  });

  test('tracks deeply nested leaf paths', () => {
    const raw = JSON.stringify([{ image: { alt: 'Bild' } }]);
    const { translatedPaths } = applyNestedJsonTranslationsTracked(raw, 'content.portfolio.slides', {
      'content.portfolio.slides.0.image.alt': 'Image',
    });
    expect(translatedPaths.has('content.portfolio.slides.0.image.alt')).toBe(true);
  });

  test('returns null json and empty set for non-JSON input', () => {
    const { json, translatedPaths } = applyNestedJsonTranslationsTracked('plain string', 'content.hero.title', {});
    expect(json).toBeNull();
    expect(translatedPaths.size).toBe(0);
  });

  test('does not add a path when no matching translation key exists', () => {
    const raw = JSON.stringify({ label: 'Start' });
    const { translatedPaths } = applyNestedJsonTranslationsTracked(raw, 'content.nav', { 'content.nav.OTHER': 'x' });
    expect(translatedPaths.size).toBe(0);
  });
});
