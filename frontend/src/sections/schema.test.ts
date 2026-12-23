/**
 * What the generated schema (the file the backend validates against) must look like. That the file is the one the TypeScript
 * source generates is `yarn schema:check`; the type-level guarantees are schema.typecheck.ts; whether a given document passes
 * is the backend's validator test. These tests pin the shape that follows from the rules in schema.ts.
 */
import fs from 'fs';
import path from 'path';

const SCHEMA_FILE = path.resolve(__dirname, '../../../backend/creative-space-backend/src/main/resources/sections/section-schema.json');

type Node = {
  type?: string | string[];
  const?: string;
  enum?: string[];
  properties?: Record<string, Node>;
  required?: string[];
  items?: Node;
  additionalProperties?: boolean | Node;
  'x-translatable'?: boolean;
  [keyword: string]: unknown;
};

const schema: { anyOf: Node[] } = JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8'));
const alternatives = schema.anyOf;
const ENVELOPE_KEYS = ['anchor', 'content', 'id', 'type', 'variant', 'visible'];

/** Every object and array node below `node`, with its path (`about.stats[].label`). */
function walk(node: Node, at: string, visit: (node: Node, at: string) => void): void {
  visit(node, at);
  Object.entries(node.properties ?? {}).forEach(([name, child]) => walk(child, at ? `${at}.${name}` : name, visit));
  if (node.items) walk(node.items, `${at}[]`, visit);
}

const typeOf = (alternative: Node) => alternative.properties!.type.const!;
const variantsOf = (alternative: Node) => {
  const variant = alternative.properties!.variant;
  return variant.const ? [variant.const] : variant.enum!;
};

describe('the section schema', () => {
  it('keeps the envelope closed: exactly the six keys, all required, a typo is refused', () => {
    expect(alternatives.length).toBeGreaterThan(0);
    alternatives.forEach((alternative) => {
      expect(typeof typeOf(alternative)).toBe('string');
      expect(alternative.additionalProperties).toBe(false);
      expect(Object.keys(alternative.properties!).sort()).toEqual(ENVELOPE_KEYS);
      expect([...alternative.required!].sort()).toEqual(ENVELOPE_KEYS);
    });
  });

  it('keeps everything below content open, at every depth: an unknown field is allowed and kept', () => {
    let visited = 0;
    alternatives.forEach((alternative) =>
      walk(alternative.properties!.content, `${typeOf(alternative)}.content`, (node, at) => {
        visited += 1;
        // A closed object anywhere below content would turn a field the schema does not know into a refusal.
        expect({ at, additionalProperties: node.additionalProperties }).not.toEqual({ at, additionalProperties: false });
      })
    );
    expect(visited).toBeGreaterThan(40); // the walk really went through the nested element types, it is not vacuous
  });

  it('marks translatable text only on strings, and every type that has text has some', () => {
    const marked: Record<string, string[]> = {};
    alternatives.forEach((alternative) =>
      walk(alternative.properties!.content, '', (node, at) => {
        if (!node['x-translatable']) return;
        const isText = node.type === 'string' || (node.type === 'array' && node.items?.type === 'string');
        expect({ at, isText }).toEqual({ at, isText: true });
        (marked[typeOf(alternative)] ||= []).push(at);
      })
    );
    // Structural sections (header, footer) carry no inline content — their text lives in branding settings.
    const STRUCTURAL = new Set(['header', 'footer']);
    alternatives.map(typeOf).filter((type) => !STRUCTURAL.has(type)).forEach((type) => expect({ type, marked: (marked[type] ?? []).length > 0 }).toEqual({ type, marked: true }));
    // A few that the editor and the translation snapshot rely on.
    expect(marked.hero).toEqual(expect.arrayContaining(['title', 'subtitle', 'buttons.primary.label']));
    expect(marked.contact).toEqual(expect.arrayContaining(['heading', 'form.successMsg', 'socials[].label']));
    expect(marked['blog-post']).toEqual(expect.arrayContaining(['title', 'excerpt', 'content', 'tags']));
  });

  it('has no posts field on the blog section: the posts are pages of their own', () => {
    const blog = alternatives.find((alternative) => typeOf(alternative) === 'blog')!;
    expect(Object.keys(blog.properties!.content.properties!)).not.toContain('posts');
  });
});
