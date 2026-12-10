import fs from 'fs';
import path from 'path';
import { sectionRegistry, definitionOf } from './registry';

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

describe('definitionOf', () => {
  it.each(Object.keys(sectionRegistry))('finds the entry of %s', (type) => {
    expect(definitionOf(type)).toBe(sectionRegistry[type as keyof typeof sectionRegistry]);
  });

  // The type is stored data: only the registry's own entries are section types, not what every object inherits.
  it.each(['carousel', '', 'Hero', ' hero', ...Object.getOwnPropertyNames(Object.prototype)])('finds nothing for the type %j', (type) => {
    expect(definitionOf(type)).toBeUndefined();
  });
});
