/**
 * Each section of the editable preview has a choice among its type's variants (#47). The real components are drawn: a switch
 * shows the other layout at once, and carries nothing of the one before it.
 */
import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PageRenderer } from './PageRenderer';
import { sectionRegistry } from './registry';

// The blog layouts differ only once there are posts, which the section reads itself.
jest.mock('../context/ContentContext', () => {
  const actual = jest.requireActual('../context/ContentContext');
  const posts = [
    { title: 'Erster', excerpt: 'Kurz', date: '2026-01-01', author: 'A' },
    { title: 'Zweiter', excerpt: 'Auch kurz', date: '2026-02-02', author: 'B' },
  ];
  return { ...actual, useContent: () => ({ ...actual.useContent(), blog: { posts } }) };
});
jest.mock('../services/api', () => ({ __esModule: true, default: {}, submitContact: jest.fn() }));

// One content per type, which each of its variants can draw.
const CONTENT: Record<string, Record<string, unknown>> = {
  hero: { title: 'Hallo', subtitle: 'Welt', buttons: { primary: { label: 'Los', href: '#contact' } }, image: { src: '/h.jpg', alt: 'H' } },
  about: { sectionTitle: 'Über uns', heading: 'Wer wir sind', paragraphs: ['Ein Absatz'], stats: [{ value: '1', label: 'Eins' }] },
  services: { sectionTitle: 'Leistungen', items: [{ icon: 'fas fa-globe', title: 'Web', text: 'Seiten' }] },
  portfolio: { sectionTitle: 'Portfolio', slides: [{ title: 'A', bg: '/1.jpg' }, { title: 'B', bg: '/2.jpg' }] },
  blog: { sectionTitle: 'Blog', readMoreLabel: 'Mehr' },
  contact: { sectionTitle: 'Kontakt', info: {}, form: { submitLabel: 'Senden' } },
  custom: { title: 'Abschnitt', text: 'Ein Text', cards: [{ title: 'Eins', text: 'Karte' }] },
  gallery: { sectionTitle: 'Galerie', images: [{ src: '/g.jpg', alt: 'G' }] },
  testimonials: { sectionTitle: 'Stimmen', items: [{ text: 'Gut', author: 'B' }] },
  faq: { sectionTitle: 'Fragen', items: [{ question: 'Warum?', answer: 'Darum.' }] },
};

const variantsOf = (type: string) => sectionRegistry[type as keyof typeof sectionRegistry].allowedVariants as readonly string[];

/** The editor's part: it holds the section and applies the choice. */
function Editor({ type, variant = variantsOf(type)[0], content = CONTENT[type], onVariantChange = () => {}, onSectionsChange = () => {} }: {
  type: string;
  variant?: string;
  content?: Record<string, unknown>;
  onVariantChange?: (sectionId: string, variant: string) => void;
  onSectionsChange?: () => void;
}) {
  const [section, setSection] = useState({ id: 's1', type, variant, visible: true, anchor: 'abschnitt', content } as any);
  return (
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <PageRenderer
        mode="preview"
        editable
        page={{ slug: 'home', title: 'Start', type: 'STANDARD', sections: [section] }}
        onSectionsChange={onSectionsChange}
        onReorder={() => {}}
        onVariantChange={(id, next) => {
          onVariantChange(id, next);
          setSection((old: any) => ({ ...old, variant: next }));
        }}
      />
    </MemoryRouter>
  );
}

const choice = () => screen.getByRole('combobox', { name: 'Variante für Section 1' }) as HTMLSelectElement;
const choose = (variant: string) => fireEvent.change(choice(), { target: { value: variant } });

afterEach(() => jest.restoreAllMocks());

describe('PageRenderer, choosing a variant', () => {
  it('lists exactly the variants the section’s type allows, with the section’s own chosen', () => {
    render(<Editor type="services" variant="list" />);

    expect(within(choice()).getAllByRole('option').map((option) => option.textContent)).toEqual(['default', 'bento', 'list', 'split']);
    expect(choice().value).toBe('list');
  });

  it('has a visible label, the word its name begins with', () => {
    render(<Editor type="services" />);

    expect(screen.getByText('Variante', { selector: 'label' })).toContainElement(choice());
  });

  it('offers no choice where there is one variant only', () => {
    render(<Editor type="cta" content={{ heading: 'Los' }} />);

    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('calls onVariantChange(sectionId, variant) and shows the new layout at once, with no edit of the content', () => {
    const onVariantChange = jest.fn();
    const onSectionsChange = jest.fn();
    const { container } = render(<Editor type="hero" onVariantChange={onVariantChange} onSectionsChange={onSectionsChange} />);
    expect(container.querySelector('.hero-split')).toBeNull();

    choose('split');

    expect(onVariantChange.mock.calls).toEqual([['s1', 'split']]);
    expect(container.querySelector('.hero-split')).not.toBeNull();
    expect(onSectionsChange).not.toHaveBeenCalled();
  });

  // Header and footer are not drawn in the editor, so they have no controls there.
  const switchable = Object.keys(sectionRegistry).filter((type) => variantsOf(type).length > 1 && type !== 'header' && type !== 'footer');

  it.each(switchable)('draws a %s section in each of its variants, one after the other', (type) => {
    // A type that gets a second variant needs a content here.
    expect(CONTENT[type]).toBeDefined();
    const error = jest.spyOn(console, 'error');
    const { container } = render(<Editor type={type} />);
    // React's generated ids (useId) are new on every mount: they are no part of the layout.
    const drawn = () => container.querySelector('section#abschnitt')?.outerHTML.replace(/:r\w+:/g, ':id:');
    const [first, ...others] = variantsOf(type);
    const markup = new Set([drawn()]);

    for (const variant of [...others, first]) {
      choose(variant);
      expect(drawn()).toBeDefined();
      markup.add(drawn());
    }

    // Every variant drew a layout of its own.
    expect(markup.size).toBe(others.length + 1);
    expect(error).not.toHaveBeenCalled();
  });

  it('draws a section that threw in one variant again in another', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    // Stored data can be wrong in a field that only one variant reads.
    const { container } = render(<Editor type="custom" variant="cards" content={{ title: 'Abschnitt', cards: 'keine Liste' }} />);
    expect(container.querySelector('section#abschnitt')).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('failed to render'), expect.any(Error));

    choose('text');

    expect(container.querySelector('section#abschnitt')).not.toBeNull();
  });
});
