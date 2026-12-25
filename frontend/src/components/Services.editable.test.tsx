import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Services from './Services';
import { EditModeContext } from '../sections/EditModeContext';
import type { SectionProps } from '../sections/types';

const content = {
  sectionTitle: 'Angebot',
  items: [
    { icon: 'fas fa-globe', title: 'Web', text: 'Seiten bauen' },
    { icon: 'fas fa-code', title: 'Code', text: 'Software bauen' },
  ],
};
const NEW_ITEM = { icon: '', title: '', text: '' };

const VARIANTS: SectionProps<'services'>['variant'][] = ['default', 'bento', 'list', 'split'];
// accessible name, position among the fields of that name, path, stored text
const FIELDS: [string, number, string, string][] = [
  ['Abschnittstitel', 0, 'sectionTitle', 'Angebot'],
  ['Leistungstitel', 1, 'items.1.title', 'Code'],
  ['Leistungstext', 0, 'items.0.text', 'Seiten bauen'],
];

const onChange = jest.fn();
const renderEditing = (ui: React.ReactElement) =>
  render(<EditModeContext.Provider value={{ onChange }}>{ui}</EditModeContext.Provider>);
const fieldNames = () => screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));

beforeEach(() => onChange.mockClear());

describe.each(VARIANTS)('services/%s inline editing', (variant) => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<Services variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
  });

  it.each(FIELDS)('reports a blur on "%s" %i as %s', (name, index, path, stored) => {
    renderEditing(<Services variant={variant} content={content} />);
    const field = screen.getAllByRole('textbox', { name })[index];
    expect(field.textContent).toBe(stored);
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers the title and a way to add a first item for empty content', () => {
    renderEditing(<Services variant={variant} content={{}} />);
    expect(fieldNames()).toEqual(['Abschnittstitel']);
    add();
    expect(onChange).toHaveBeenCalledWith('items', [NEW_ITEM]);
  });

  it('offers both text fields of an item that is still empty', () => {
    renderEditing(<Services variant={variant} content={{ items: [NEW_ITEM] }} />);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Leistungstitel', 'Leistungstext']);
  });

  it('adds, removes and moves items with controls inside the item', () => {
    renderEditing(<Services variant={variant} content={content} />);
    const item = within(screen.getByText('Web').closest<HTMLElement>('.service-card, li')!);
    fireEvent.click(item.getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [content.items[1]]);
    fireEvent.click(item.getByRole('button', { name: 'Nach unten verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [content.items[1], content.items[0]]);
    add();
    expect(onChange).toHaveBeenLastCalledWith('items', [...content.items, NEW_ITEM]);
  });
});
