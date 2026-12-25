import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Testimonials from './Testimonials';
import { fieldNames, renderEditing, setTextAndBlur } from '../sections/editingTestUtils';
import type { SectionProps } from '../sections/types';

const content = {
  sectionTitle: 'Stimmen',
  items: [
    { text: 'Toll', author: 'Anna', image: '/a.jpg' },
    { text: 'Prima', author: 'Ben' },
    { text: 'Gut', author: 'Cem' },
  ],
};
const NEW_ITEM = { text: '', author: '' };

const VARIANTS: SectionProps<'testimonials'>['variant'][] = ['grid', 'featured'];
// accessible name, position among the fields of that name, path, stored text
const FIELDS: [string, number, string, string][] = [
  ['Abschnittstitel', 0, 'sectionTitle', 'Stimmen'],
  ['Zitat', 0, 'items.0.text', 'Toll'],
  ['Autor', 1, 'items.1.author', 'Ben'],
  ['Zitat', 2, 'items.2.text', 'Gut'],
];

const onChange = jest.fn();
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
const quote = (text: string) => within(screen.getByText(text).closest('blockquote')!);

beforeEach(() => onChange.mockClear());

describe.each(VARIANTS)('testimonials/%s inline editing', (variant) => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<Testimonials variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add, button')).toBeNull();
    content.items.forEach(({ text, author }) => {
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.getByText(author)).toBeInTheDocument();
    });
    // Only the featured layout sets the first quote apart.
    expect(container.querySelectorAll('.testimonials-featured__quote')).toHaveLength(variant === 'featured' ? 1 : 0);
    expect(container.querySelectorAll('.testimonial-card')).toHaveLength(variant === 'featured' ? 2 : 3);
  });

  it.each(FIELDS)('reports a blur on "%s" %i as %s', (name, index, path, stored) => {
    renderEditing(<Testimonials variant={variant} content={content} />, onChange);
    const field = screen.getAllByRole('textbox', { name })[index];
    expect(field.textContent).toBe(stored);
    setTextAndBlur(field, 'Neu');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers the title and a way to add a first item for empty content', () => {
    renderEditing(<Testimonials variant={variant} content={{}} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel']);
    add();
    expect(onChange).toHaveBeenCalledWith('items', [NEW_ITEM]);
  });

  it('offers both text fields of an item that is still empty, and a way to add another', () => {
    renderEditing(<Testimonials variant={variant} content={{ items: [NEW_ITEM] }} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Zitat', 'Autor']);
    add();
    expect(onChange).toHaveBeenCalledWith('items', [NEW_ITEM, NEW_ITEM]);
  });

  it('removes and moves items with controls inside the item', () => {
    renderEditing(<Testimonials variant={variant} content={content} />, onChange);
    const [first, second, third] = content.items;
    // The middle item: a wrong index or offset would remove or move another one.
    fireEvent.click(quote('Prima').getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [first, third]);
    fireEvent.click(quote('Prima').getByRole('button', { name: 'Nach unten verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [first, third, second]);
    // The first item: the large quote of the featured layout.
    fireEvent.click(quote('Toll').getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [second, third]);
  });
});
