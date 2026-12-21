/**
 * The labels that ship with the app, in German and English (the two languages of the site: `supportedLngs` of i18n.js).
 *
 * They are the namespace "ui" of i18next, apart from the namespace "translation", which the API answers (the translations table of the
 * backend). These are the names that a screen reader reads out, and they must be right from the first paint and when the API does not answer;
 * they are not text of the site that an editor changes. A namespace that is bundled for a language is never asked of the backend, so they must
 * not be put into "translation": the translations of the API would not be loaded any more.
 *
 * A component asks for one with `useTranslation('ui')`; i18n.js bundles them, and so does the setup of the Jest tests.
 *
 * `header.language` is the name of the language button: the site has these two languages, so the button always offers the other one, and
 * the two letters that are drawn on it are in the name (a name has to have the label that is drawn, WCAG 2.5.3). `header.colorMode.*` is the
 * name of the colour scheme button, one per state: the one that is set, and the one that a press moves on to (light, dark, auto, light).
 */
export const uiResources = {
  de: {
    ui: {
      hero: { scrollDown: 'Zum nächsten Abschnitt' },
      portfolio: { carousel: 'Portfolio-Präsentation', prev: 'Vorheriges Projekt', next: 'Nächstes Projekt', dots: 'Projektauswahl' },
      header: {
        language: 'Zu Englisch wechseln (EN)',
        colorMode: {
          light: 'Farbschema: Hell, wechselt zu Dunkel',
          dark: 'Farbschema: Dunkel, wechselt zu Automatisch',
          auto: 'Farbschema: Automatisch (Systemeinstellung), wechselt zu Hell',
        },
      },
    },
  },
  en: {
    ui: {
      hero: { scrollDown: 'Go to next section' },
      portfolio: { carousel: 'Portfolio slideshow', prev: 'Previous project', next: 'Next project', dots: 'Select project' },
      header: {
        language: 'Switch to German (DE)',
        colorMode: {
          light: 'Color scheme: light, switches to dark',
          dark: 'Color scheme: dark, switches to automatic',
          auto: 'Color scheme: automatic (system setting), switches to light',
        },
      },
    },
  },
};
