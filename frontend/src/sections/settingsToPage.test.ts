import { settingsToPage } from './settingsToPage';

const block = (id: string, enabled = true) => ({ id, enabled });
const BUILT_IN = ['hero', 'about', 'services', 'portfolio', 'blog', 'contact'];
const content = (extra: Record<string, unknown> = {}) => ({
  hero: { title: 'Hallo' },
  about: { sectionTitle: 'Über uns' },
  services: { items: [] },
  portfolio: { slides: [] },
  blog: { sectionTitle: 'Blog' },
  contact: { sectionTitle: 'Kontakt' },
  ...extra,
});
const summary = (page: ReturnType<typeof settingsToPage>) => page.sections.map((s) => [s.id, s.type, s.variant, s.visible, s.anchor]);

describe('settingsToPage', () => {
  it('draws the default order when the Settings carry no block order, or an empty one', () => {
    [undefined, [], 'nonsense'].forEach((blockOrder) => {
      const page = settingsToPage(content({ blockOrder }));
      expect(page.sections.map((s) => s.id)).toEqual(BUILT_IN);
      expect(page.sections.every((s) => s.visible && s.variant === 'default' && s.anchor === s.type)).toBe(true);
    });
  });

  it('turns every block into a section of its own type, in the order of the blocks, carrying the content of the Settings', () => {
    const page = settingsToPage(content({ blockOrder: [block('contact'), block('hero')] }));
    expect(summary(page)).toEqual([
      ['contact', 'contact', 'default', true, 'contact'],
      ['hero', 'hero', 'default', true, 'hero'],
    ]);
    expect(page.sections[0].content).toEqual({ sectionTitle: 'Kontakt' });
    expect(page.sections[1].content).toEqual({ title: 'Hallo' });
  });

  it('keeps a disabled block as a section that is not visible', () => {
    const page = settingsToPage(content({ blockOrder: [block('hero'), block('about', false)] }));
    expect(summary(page)).toEqual([
      ['hero', 'hero', 'default', true, 'hero'],
      ['about', 'about', 'default', false, 'about'],
    ]);
  });

  it('turns a custom section into a section of type custom: its template is the variant, its id the anchor', () => {
    const team = { id: 'team', title: 'Team', template: 'text', text: 'Ein Text' };
    const cards = { id: 'karten', title: 'Karten', template: 'cards', cards: [] };
    const other = { id: 'sonst', title: 'Sonst', template: 'something else' };
    const none = { id: 'ohne', title: 'Ohne' };
    const page = settingsToPage(content({ blockOrder: ['team', 'karten', 'sonst', 'ohne'].map((id) => block(id)), customSections: [team, cards, other, none] }));
    expect(summary(page)).toEqual([
      ['team', 'custom', 'text', true, 'team'],
      ['karten', 'custom', 'cards', true, 'karten'],
      ['sonst', 'custom', 'text', true, 'sonst'],
      ['ohne', 'custom', 'text', true, 'ohne'],
    ]);
    expect(page.sections[0].content).toBe(team);
  });

  it('lets a built-in id win over a custom section of the same id, and the last of two custom sections with one id win', () => {
    const page = settingsToPage(
      content({
        blockOrder: [block('hero'), block('team')],
        customSections: [{ id: 'hero', title: 'Falscher Held' }, { id: 'team', title: 'Erstes' }, { id: 'team', title: 'Zweites' }],
      }),
    );
    expect(page.sections[0].type).toBe('hero');
    expect(page.sections[0].content).toEqual({ title: 'Hallo' });
    expect(page.sections[1].content).toEqual({ id: 'team', title: 'Zweites' });
  });

  it('drops a block that is neither a built-in nor an existing custom section', () => {
    const page = settingsToPage(content({ blockOrder: [block('hero'), block('geloescht'), block('contact')], customSections: [{ title: 'ohne id' }, null] }));
    expect(page.sections.map((s) => s.id)).toEqual(['hero', 'contact']);
  });

  it('is the home page', () => {
    expect(settingsToPage(content())).toMatchObject({ slug: 'home', type: 'STANDARD' });
  });
});
