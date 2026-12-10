import type { Section } from './schema';
import type { PageModel } from './types';

const BUILT_IN = ['hero', 'about', 'services', 'portfolio', 'blog', 'contact'];

/** What a site whose Settings carry no block order has always started with. */
const DEFAULT_BLOCK_ORDER = BUILT_IN.map((id) => ({ id, enabled: true }));

/**
 * The home page as the legacy Settings describe it. Until the cutover (24.3.1) the site keeps reading the Settings and
 * draws this page; the same rules the Settings-to-Pages mapper (#33) writes into the mirror: a block is a section when it
 * is enabled, a built-in id wins over a custom section of the same id, and a custom section's `template` is its variant.
 * A block that is neither a built-in nor an existing custom section is dropped (the page builder removes the block when it
 * deletes the section, so only hand-edited Settings have one).
 */
export function settingsToPage(content: any): PageModel {
  const order = Array.isArray(content.blockOrder) && content.blockOrder.length > 0 ? content.blockOrder : DEFAULT_BLOCK_ORDER;
  const custom = new Map<string, any>();
  (Array.isArray(content.customSections) ? content.customSections : []).forEach((section: any) => {
    if (section?.id) custom.set(section.id, section);
  });

  const sections: Section[] = [];
  order.forEach((block: any) => {
    const visible = Boolean(block.enabled);
    if (BUILT_IN.includes(block.id)) {
      sections.push({ id: block.id, type: block.id, variant: 'default', visible, anchor: block.id, content: content[block.id] } as Section);
    } else if (custom.has(block.id)) {
      const section = custom.get(block.id);
      sections.push({
        id: block.id,
        type: 'custom',
        variant: section.template === 'cards' ? 'cards' : 'text',
        visible,
        anchor: block.id,
        content: section,
      } as Section);
    }
  });

  return { slug: 'home', title: '', type: 'STANDARD', sections };
}
