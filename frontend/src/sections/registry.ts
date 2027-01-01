import type { ComponentType } from 'react';
import type { SectionType } from './schema';
import type { ContentOf, SectionProps, VariantOf } from './types';
import Hero from '../components/Hero';
import About from '../components/About';
import Services from '../components/Services';
import Portfolio from '../components/Portfolio';
import Blog from '../components/Blog';
import Contact from '../components/Contact';
import CustomSection from '../components/CustomSection';
import BlogPost from '../components/BlogPost';
import Header from '../components/Header';
import Footer from '../components/Footer';
import Gallery from '../components/Gallery';
import Testimonials from '../components/Testimonials';
import Faq from '../components/Faq';
import Cta from '../components/Cta';
import Timeline from '../components/Timeline';
import RichText from '../components/RichText';

export interface SectionDefinition<T extends SectionType> {
  /** Every variant the schema accepts for the type; the first one is the layout a new section starts with. */
  allowedVariants: readonly [VariantOf<T>, ...VariantOf<T>[]];
  /** Renders a section of the type. It gets the section's content and its variant, nothing of the page around it. */
  component: ComponentType<SectionProps<T>>;
  /**
   * Placeholder content for a new section, a fresh object on every call: a text for every field the component shows, no picture, and
   * no address but `#contact`, so that a new button leads somewhere before a target is typed into its field.
   */
  defaultContent: (variant: VariantOf<T>) => ContentOf<T>;
  /** The Settings flag that switches the section off on the live site (decision 10); `preview` ignores it. */
  feature?: string;
}

/**
 * One entry per section type. The mapped type is exhaustive: a type added to `Section` without an entry here, or an entry
 * for a type that does not exist, does not compile (`yarn build` type-checks). A variant that is not in the schema does
 * not compile either, and registry.test.ts checks the other direction: that no variant of the schema is missing.
 */
export const sectionRegistry: { [T in SectionType]: SectionDefinition<T> } = {
  hero: {
    allowedVariants: ['default', 'split', 'editorial', 'bento'],
    component: Hero,
    // No button labels: a button shows on the site once one is typed.
    defaultContent: () => ({
      title: 'Neue Überschrift',
      subtitle: 'Untertitel',
      buttons: { primary: { href: '#contact' }, secondary: { href: '#contact' } },
    }),
  },
  about: {
    allowedVariants: ['default', 'editorial', 'statistics'],
    component: About,
    defaultContent: () => ({
      sectionTitle: 'Über uns',
      heading: 'Wer wir sind',
      paragraphs: ['Beschreiben Sie hier, wer Sie sind.', 'Und was Sie auszeichnet.'],
      stats: [{ value: '10', label: 'Erste Kennzahl' }, { value: '100', label: 'Zweite Kennzahl' }],
      badge: 'Neu',
      button: { label: 'Mehr erfahren', href: '#contact' },
    }),
  },
  services: {
    allowedVariants: ['default', 'bento', 'list', 'split'],
    component: Services,
    defaultContent: () => ({
      sectionTitle: 'Leistungen',
      items: [
        { icon: 'fas fa-star', title: 'Erste Leistung', text: 'Beschreiben Sie hier Ihre erste Leistung.' },
        { icon: 'fas fa-star', title: 'Zweite Leistung', text: 'Beschreiben Sie hier Ihre zweite Leistung.' },
      ],
    }),
  },
  portfolio: {
    allowedVariants: ['default', 'grid', 'masonry', 'featured'],
    component: Portfolio,
    // No slides: one without a picture is a broken image.
    defaultContent: () => ({ sectionTitle: 'Portfolio', slides: [] }),
    feature: 'feature.portfolio.enabled',
  },
  blog: {
    allowedVariants: ['default', 'magazine', 'featured'],
    component: Blog,
    defaultContent: () => ({ sectionTitle: 'Blog', readMoreLabel: 'Weiterlesen' }),
    feature: 'feature.blog.enabled',
  },
  contact: {
    allowedVariants: ['default', 'minimal', 'full-width'],
    component: Contact,
    defaultContent: () => ({
      sectionTitle: 'Kontakt',
      heading: 'Schreiben Sie uns',
      subtext: 'Wir freuen uns auf Ihre Nachricht.',
      info: { address: 'Musterstraße 1, 12345 Musterstadt', phone: '+49 000 000000', email: 'info@example.com' },
      form: {
        namePlaceholder: 'Name *',
        emailPlaceholder: 'E-Mail *',
        subjectPlaceholder: 'Betreff (optional)',
        messagePlaceholder: 'Nachricht *',
        uploadLabel: 'Dokumente anhängen (optional)',
        dropzoneText: 'Dateien hierher ziehen oder klicken',
        dropzoneDragging: 'Dateien hier ablegen',
        dropzoneHint: 'Erlaubt: {{types}} • max. {{maxSizeMb}} MB • bis zu {{maxFiles}} Dateien',
        submitLabel: 'Nachricht senden',
        sendingLabel: 'Wird gesendet …',
        successMsg: 'Nachricht erfolgreich gesendet!',
      },
    }),
  },
  custom: {
    allowedVariants: ['text', 'cards'],
    component: CustomSection,
    // What either variant shows, so that a change of variant finds its texts.
    defaultContent: () => ({
      title: 'Neuer Abschnitt',
      heading: 'Überschrift',
      text: 'Hier steht Ihr Text.',
      cards: [{ title: 'Erste Karte', text: 'Text der ersten Karte.' }, { title: 'Zweite Karte', text: 'Text der zweiten Karte.' }],
      button: { href: '#contact' },
    }),
  },
  'blog-post': {
    allowedVariants: ['default'],
    component: BlogPost,
    defaultContent: () => ({ title: 'Neuer Beitrag', content: 'Hier steht der Text des Beitrags.', date: 'Datum', author: 'Autor' }),
  },
  // Structural sections: rendered by App.js outside the page body; registered here so the Admin UI
  // can enumerate their variants (issue #38). The components read content/variant from context/settings.
  header: {
    allowedVariants: ['classic', 'floating', 'minimal'],
    component: Header as ComponentType<SectionProps<'header'>>,
    defaultContent: () => ({}),
  },
  footer: {
    allowedVariants: ['large-cta', 'minimal', 'multi-column'],
    component: Footer as ComponentType<SectionProps<'footer'>>,
    defaultContent: () => ({}),
  },
  gallery: {
    allowedVariants: ['grid', 'masonry', 'lightbox'],
    component: Gallery,
    defaultContent: () => ({ sectionTitle: 'Galerie', images: [] }),
  },
  'rich-text': {
    allowedVariants: ['default'],
    component: RichText,
    defaultContent: () => ({ sectionTitle: 'Neuer Abschnitt', content: 'Hier steht Ihr Text.' }),
  },
  cta: {
    allowedVariants: ['default'],
    component: Cta,
    defaultContent: () => ({
      sectionTitle: 'Jetzt starten',
      heading: 'Bereit für den nächsten Schritt?',
      text: 'Schreiben Sie uns, wir melden uns.',
      button: { label: 'Mehr erfahren', href: '#contact' },
    }),
  },
  timeline: {
    allowedVariants: ['default'],
    component: Timeline,
    defaultContent: () => ({
      sectionTitle: 'Zeitleiste',
      items: [
        { date: 'Jahr', title: 'Erster Meilenstein', text: 'Was ist passiert?' },
        { date: 'Jahr', title: 'Zweiter Meilenstein', text: 'Was ist passiert?' },
      ],
    }),
  },
  testimonials: {
    allowedVariants: ['grid', 'featured'],
    component: Testimonials,
    defaultContent: () => ({
      sectionTitle: 'Kundenstimmen',
      items: [{ text: 'Hier steht eine Kundenstimme.', author: 'Name' }, { text: 'Hier steht eine weitere Kundenstimme.', author: 'Name' }],
    }),
  },
  faq: {
    allowedVariants: ['accordion', 'split'],
    component: Faq,
    defaultContent: () => ({
      sectionTitle: 'Häufige Fragen',
      items: [{ question: 'Erste Frage?', answer: 'Die Antwort darauf.' }, { question: 'Zweite Frage?', answer: 'Die Antwort darauf.' }],
    }),
  },
};

/** The types the library offers: header and footer come from the branding settings, and a post page has its post already. */
export const ADDABLE_TYPES = (Object.keys(sectionRegistry) as SectionType[]).filter(
  (type) => type !== 'header' && type !== 'footer' && type !== 'blog-post',
);

/**
 * The definition of a section type, or nothing. The type comes from stored data, so only the registry's own entries count:
 * what every object inherits (`constructor`, `toString`, `__proto__`, ...) is not a section type, and a section "of" such a
 * type is as unknown as any other. `hasOwnProperty.call` and not `Object.hasOwn`: the build does not polyfill, and a browser
 * that lacks `Object.hasOwn` would fail on every section.
 */
export function definitionOf(type: string): SectionDefinition<any> | undefined {
  return Object.prototype.hasOwnProperty.call(sectionRegistry, type)
    ? (sectionRegistry as Record<string, SectionDefinition<any>>)[type]
    : undefined;
}
