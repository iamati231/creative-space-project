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

  // The two controls of the pill of the header. The language button is named for what it does (the other language of the two, and the two
  // letters that are drawn on it, so that the name has the label), the colour scheme button for the state that is set and the one it moves to.
  it('name the language button of the header: the language it switches to, and the code that is drawn on it', () => {
    expect(uiResources.de.ui.header.language).toBe('Zu Englisch wechseln (EN)');
    expect(uiResources.en.ui.header.language).toBe('Switch to German (DE)');
  });

  it('name the three states of the colour scheme button of the header: the one that is set, and the one it moves to', () => {
    expect(uiResources.de.ui.header.colorMode).toEqual({
      light: 'Farbschema: Hell, wechselt zu Dunkel',
      dark: 'Farbschema: Dunkel, wechselt zu Automatisch',
      auto: 'Farbschema: Automatisch (Systemeinstellung), wechselt zu Hell',
    });
    expect(uiResources.en.ui.header.colorMode).toEqual({
      light: 'Color scheme: light, switches to dark',
      dark: 'Color scheme: dark, switches to automatic',
      auto: 'Color scheme: automatic (system setting), switches to light',
    });
  });

  it('give the four names of the pill four different words, in each language', () => {
    for (const bundle of [uiResources.de.ui.header, uiResources.en.ui.header]) {
      const names = [bundle.language, ...Object.values(bundle.colorMode)];
      expect(new Set(names).size).toBe(4);
    }
  });
});
