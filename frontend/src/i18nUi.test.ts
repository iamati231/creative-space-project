/**
 * The labels that ship with the app (i18nUi.ts): they exist in the two languages of the site and in no other, they are the same labels in
 * both, and none is empty. Turkish, or any third language, is not a language of the site (`supportedLngs` of i18n.js, pinned by i18n.test.js).
 */
import { uiResources } from './i18nUi';

/** Every leaf of a tree of labels, by the path to it: "hero.scrollDown". */
const leaves = (tree: Record<string, unknown>, prefix = ''): [string, unknown][] =>
  Object.entries(tree).flatMap(([key, value]) =>
    value !== null && typeof value === 'object' ? leaves(value as Record<string, unknown>, `${prefix}${key}.`) : [[`${prefix}${key}`, value] as [string, unknown]],
  );

describe('the labels that ship with the app', () => {
  it('are in German and English, and in no other language', () => {
    expect(Object.keys(uiResources).sort()).toEqual(['de', 'en']);
  });

  it('are the namespace "ui" and nothing else: the namespace of the API ("translation") is never bundled, or it would not be loaded', () => {
    for (const bundle of Object.values(uiResources)) expect(Object.keys(bundle)).toEqual(['ui']);
  });

  it('have the same keys in both languages, and no label is empty', () => {
    const german = leaves(uiResources.de.ui);
    const english = leaves(uiResources.en.ui);
    expect(english.map(([key]) => key)).toEqual(german.map(([key]) => key));
    for (const [key, value] of [...german, ...english]) expect([key, typeof value === 'string' && value.trim().length > 0]).toEqual([key, true]);
  });

  it('name the arrow of the hero: "Zum nächsten Abschnitt" in German, "Go to next section" in English', () => {
    expect(uiResources.de.ui.hero.scrollDown).toBe('Zum nächsten Abschnitt');
    expect(uiResources.en.ui.hero.scrollDown).toBe('Go to next section');
  });
});
