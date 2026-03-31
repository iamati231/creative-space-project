import {
  applyNestedJsonTranslations,
  collectStringLeaves,
  formatJsonIfPossible,
  normalizeValueForStorage,
  setLeafValue,
} from './translationUtils';

describe('translationUtils', () => {
  test('applyNestedJsonTranslations translates nested JSON array fields', () => {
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

  test('collectStringLeaves returns leaf paths including nested arrays', () => {
    const leaves = collectStringLeaves({
      title: 'A',
      slides: [{ subtitle: 'B' }],
    });

    expect(leaves).toEqual(
      expect.arrayContaining([
        { path: 'title', value: 'A' },
        { path: 'slides.0.subtitle', value: 'B' },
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
});
