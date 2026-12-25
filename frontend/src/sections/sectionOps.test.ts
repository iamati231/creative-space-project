import { duplicateSection, newId, uniqueAnchor } from './sectionOps';
import type { Section } from './schema';

const SECTION: Section = {
  id: 's1',
  type: 'about',
  variant: 'default',
  visible: true,
  anchor: 'about',
  content: { heading: 'Wer wir sind', paragraphs: ['Eins'] },
};

describe('duplicateSection', () => {
  it('returns a deep clone with a new id, same content', () => {
    const copy = duplicateSection(SECTION, []);

    expect(copy).toEqual({ ...SECTION, id: copy.id });
    expect(copy.id).toMatch(/^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/);
    expect((copy.content as any).paragraphs).not.toBe((SECTION.content as any).paragraphs);
  });

  it('keeps the anchor when it does not collide', () => {
    expect(duplicateSection(SECTION, ['hero']).anchor).toBe('about');
  });

  it('suffixes -2 when the anchor collides once', () => {
    expect(duplicateSection(SECTION, ['about']).anchor).toBe('about-2');
  });

  it('suffixes -3 when -2 is taken too, as after duplicating the same section twice', () => {
    const first = duplicateSection(SECTION, ['about']);
    const second = duplicateSection(SECTION, ['about', first.anchor]);

    expect([first.anchor, second.anchor]).toEqual(['about-2', 'about-3']);
    expect(second.id).not.toBe(first.id);
  });
});

// Over plain http on another host than localhost, a browser has getRandomValues but no randomUUID.
describe('without crypto.randomUUID', () => {
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const { randomUUID } = window.crypto;
  beforeEach(() => {
    delete (window.crypto as any).randomUUID;
  });
  afterEach(() => {
    window.crypto.randomUUID = randomUUID;
  });

  it('newId makes a random v4 UUID all the same', () => {
    const [first, second] = [newId(), newId()];

    expect(first).toMatch(UUID_V4);
    expect(second).toMatch(UUID_V4);
    expect(second).not.toBe(first);
  });

  it('a section is duplicated all the same', () => {
    expect(duplicateSection(SECTION, []).id).toMatch(UUID_V4);
  });
});

describe('uniqueAnchor', () => {
  it('leaves an empty anchor empty', () => {
    expect(uniqueAnchor('', ['', 'about'])).toBe('');
  });

  // The backend refuses an anchor of more than 100 characters, and with it the whole save.
  it('cuts a long anchor so that the suffixed one has 100 characters', () => {
    const long = 'a'.repeat(100);

    const first = uniqueAnchor(long, [long]);

    expect(first).toBe(`${'a'.repeat(98)}-2`);
    expect(uniqueAnchor(long, [long, first])).toBe(`${'a'.repeat(98)}-3`);
  });
});
