import fs from 'fs';
import path from 'path';
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { EditModeContext } from './EditModeContext';
import { SectionRenderer, SectionRendererProps } from './SectionRenderer';
import { sectionRegistry, definitionOf, ADDABLE_TYPES } from './registry';

const SCHEMA_FILE = path.resolve(__dirname, '../../../backend/creative-space-backend/src/main/resources/sections/section-schema.json');

type Alternative = { properties: { type: { const: string }; variant: { const?: string; enum?: string[] } } };
const alternatives: Alternative[] = JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8')).anyOf;

/** The variants the schema accepts per type (a type may be spread over several alternatives later). */
const schemaVariants: Record<string, string[]> = {};
alternatives.forEach(({ properties }) => {
  const variants = properties.variant.const ? [properties.variant.const] : properties.variant.enum!;
  schemaVariants[properties.type.const] = [...(schemaVariants[properties.type.const] ?? []), ...variants];
});

describe('the section registry', () => {
  it('has an entry for every type of the schema and none for a type it does not have', () => {
    expect(Object.keys(sectionRegistry).sort()).toEqual(Object.keys(schemaVariants).sort());
  });

  it.each(Object.keys(sectionRegistry))('lists exactly the variants the schema accepts for %s', (type) => {
    const registered = [...sectionRegistry[type as keyof typeof sectionRegistry].allowedVariants].sort();
    expect(registered).toEqual([...schemaVariants[type]].sort());
  });

  it.each(Object.keys(sectionRegistry))('has a component for %s', (type) => {
    expect(typeof sectionRegistry[type as keyof typeof sectionRegistry].component).toBe('function');
  });
});

describe('the content of a new section', () => {
  // Every object in a content, at any depth: two sections that share one of them would share an edit.
  const objectsIn = (value: unknown): unknown[] =>
    value !== null && typeof value === 'object' ? [value, ...Object.values(value).flatMap(objectsIn)] : [];

  it.each(Object.keys(sectionRegistry))('has a defaultContent function for %s', (type) => {
    const { allowedVariants, defaultContent } = definitionOf(type)!;
    for (const variant of allowedVariants) {
      const first = defaultContent(variant);
      expect(Object.getPrototypeOf(first)).toBe(Object.prototype);
      const own = new Set(objectsIn(first));
      expect(objectsIn(defaultContent(variant)).filter((object) => own.has(object))).toEqual([]);
    }
  });

  // A button of the hero or of a custom section has no label: it shows on the site once one is typed.
  const UNLABELLED: Record<string, string[]> = { hero: ['Erster Button', 'Zweiter Button'], custom: ['Button'] };

  it.each(ADDABLE_TYPES)('fills every other text that %s shows, in every variant', (type) => {
    const { allowedVariants, defaultContent } = definitionOf(type)!;
    for (const variant of allowedVariants) {
      const props = { type, variant, content: defaultContent(variant), anchor: 'a' } as SectionRendererProps;
      const { container, unmount } = render(
        createElement(EditModeContext.Provider, { value: { onChange: () => {} } }, createElement(SectionRenderer, props)),
      );
      const empty = Array.from(container.querySelectorAll('[data-editable]:empty'), (field) => field.getAttribute('aria-label')!);
      expect(empty.filter((name) => !UNLABELLED[type]?.includes(name))).toEqual([]);
      unmount();
    }
  });

  it('ADDABLE_TYPES has exactly 13 entries and excludes header, footer and blog-post', () => {
    expect(ADDABLE_TYPES).toEqual([
      'hero', 'about', 'services', 'portfolio', 'blog', 'contact', 'custom', 'gallery', 'rich-text', 'cta', 'timeline', 'testimonials', 'faq',
    ]);
  });
});

describe('definitionOf', () => {
  it.each(Object.keys(sectionRegistry))('finds the entry of %s', (type) => {
    expect(definitionOf(type)).toBe(sectionRegistry[type as keyof typeof sectionRegistry]);
  });

  // The type is stored data: only the registry's own entries are section types, not what every object inherits.
  it.each(['carousel', '', 'Hero', ' hero', ...Object.getOwnPropertyNames(Object.prototype)])('finds nothing for the type %j', (type) => {
    expect(definitionOf(type)).toBeUndefined();
  });
});
