import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Timeline from './Timeline';
import { renderEditing } from '../sections/editingTestUtils';

const content = {
  sectionTitle: 'Weg',
  items: [
    { date: '2019', title: 'Start', text: 'Gegründet' },
    { date: '2021', title: 'Umzug', text: 'Neue Räume' },
  ],
};
const NEW_ITEM = { title: '', text: '', date: '' };
// accessible name, position among the fields of that name, path, stored text
const FIELDS: [string, number, string, string][] = [
  ['Abschnittstitel', 0, 'sectionTitle', 'Weg'],
  ['Datum', 1, 'items.1.date', '2021'],
  ['Eintragstitel', 0, 'items.0.title', 'Start'],
  ['Eintragstext', 1, 'items.1.text', 'Neue Räume'],
];

const onChange = jest.fn();
const fieldNames = () => screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));

beforeEach(() => onChange.mockClear());

describe('timeline inline editing', () => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<Timeline variant="default" content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
  });

  it.each(FIELDS)('reports a blur on "%s" %i as %s', (name, index, path, stored) => {
    renderEditing(<Timeline variant="default" content={content} />, onChange);
    const field = screen.getAllByRole('textbox', { name })[index];
    expect(field.textContent).toBe(stored);
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers the title and a way to add a first item for empty content', () => {
    renderEditing(<Timeline variant="default" content={{}} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel']);
    add();
    expect(onChange).toHaveBeenCalledWith('items', [NEW_ITEM]);
  });

  it('offers every field of an item that is still empty', () => {
    renderEditing(<Timeline variant="default" content={{ items: [NEW_ITEM] }} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Datum', 'Eintragstitel', 'Eintragstext']);
  });

  it('adds, removes and moves items with controls inside the item', () => {
    renderEditing(<Timeline variant="default" content={content} />, onChange);
    const [first, second] = content.items;
    // In the text column: the item itself is a flex row of the marker and that column.
    const item = within(screen.getByText('Start').closest<HTMLElement>('.timeline__content')!);
    fireEvent.click(item.getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [second]);
    fireEvent.click(item.getByRole('button', { name: 'Nach unten verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [second, first]);
    add();
    expect(onChange).toHaveBeenLastCalledWith('items', [first, second, NEW_ITEM]);
  });
});
