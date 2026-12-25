import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Faq from './Faq';
import { fieldNames, renderEditing, setTextAndBlur } from '../sections/editingTestUtils';
import type { SectionProps } from '../sections/types';

const content = {
  sectionTitle: 'Hilfe',
  items: [
    { question: 'Wie?', answer: 'So.' },
    { question: 'Wann?', answer: 'Heute.' },
    { question: 'Wo?', answer: 'Hier.' },
  ],
};
const NEW_ITEM = { question: '', answer: '' };

const VARIANTS: SectionProps<'faq'>['variant'][] = ['accordion', 'split'];
// accessible name, position among the fields of that name, path, stored text
const FIELDS: [string, number, string, string][] = [
  ['Abschnittstitel', 0, 'sectionTitle', 'Hilfe'],
  ['Frage', 1, 'items.1.question', 'Wann?'],
  ['Antwort', 2, 'items.2.answer', 'Hier.'],
];

const onChange = jest.fn();
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
/** The answers that can be read: the accordion keeps the closed ones in the DOM, in hidden panels. */
const shownAnswers = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('p')).filter((p) => !p.closest('[hidden]')).map((p) => p.textContent);
/** What each question button says about its answer. */
const expanded = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[aria-expanded]')).map((button) => button.getAttribute('aria-expanded'));

beforeEach(() => onChange.mockClear());

describe.each(VARIANTS)('faq/%s inline editing', (variant) => {
  it('adds nothing editable with editing off, and shows only the opened answer', () => {
    const { container } = render(<Faq variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
    expect(shownAnswers(container)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /Wann/ }));
    expect(shownAnswers(container)).toEqual(['Heute.']);
    expect(expanded(container)).toEqual(['false', 'true', 'false']);
    // Only the split layout announces the answer it swaps in.
    expect(container.querySelectorAll('[aria-live="polite"]')).toHaveLength(variant === 'split' ? 1 : 0);
  });

  it.each(FIELDS)('reports a blur on "%s" %i as %s', (name, index, path, stored) => {
    renderEditing(<Faq variant={variant} content={content} />, onChange);
    const field = screen.getAllByRole('textbox', { name })[index];
    expect(field.textContent).toBe(stored);
    setTextAndBlur(field, 'Neu');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('neither opens nor closes when a click goes into a question to edit it', () => {
    const { container } = renderEditing(<Faq variant={variant} content={content} />, onChange);
    const field = screen.getAllByRole('textbox', { name: 'Frage' })[1];
    // Neither `hidden` nor `aria-expanded` can tell: every answer is shown, and said to be, while editing.
    const marked = () => container.querySelectorAll('.is-open, .is-active').length;

    fireEvent.click(field);
    expect(marked()).toBe(0);
    // The button around the field still toggles, so these lines can fail.
    fireEvent.click(field.closest('button')!);
    expect(marked()).toBe(1);
    fireEvent.click(field);
    expect(marked()).toBe(1);
  });

  it('shows every answer while editing, says so, and announces none of the typing', () => {
    const { container } = renderEditing(<Faq variant={variant} content={content} />, onChange);
    expect(shownAnswers(container)).toEqual(['So.', 'Heute.', 'Hier.']);
    expect(expanded(container)).toEqual(['true', 'true', 'true']);
    fireEvent.click(container.querySelector('button')!);
    expect(shownAnswers(container)).toEqual(['So.', 'Heute.', 'Hier.']);
    expect(expanded(container)).toEqual(['true', 'true', 'true']);
    expect(container.querySelector('[aria-live]')).toBeNull();
  });

  it('offers the title and a way to add a first item for empty content', () => {
    renderEditing(<Faq variant={variant} content={{}} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel']);
    add();
    expect(onChange).toHaveBeenCalledWith('items', [NEW_ITEM]);
  });

  it('offers both text fields of an item that is still empty', () => {
    renderEditing(<Faq variant={variant} content={{ items: [NEW_ITEM] }} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Frage', 'Antwort']);
  });

  it('adds, removes and moves items with controls beside the question button', () => {
    const { container } = renderEditing(<Faq variant={variant} content={content} />, onChange);
    const [first, second, third] = content.items;
    expect(container.querySelector('button button, button .pe-item-controls')).toBeNull();
    // The middle item: a wrong index would remove or move another one.
    const item = within(screen.getByText('Wann?').closest<HTMLElement>('dt, li')!);
    fireEvent.click(item.getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [first, third]);
    fireEvent.click(item.getByRole('button', { name: 'Nach unten verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('items', [first, third, second]);
    add();
    expect(onChange).toHaveBeenLastCalledWith('items', [...content.items, NEW_ITEM]);
    // After the whole list: inside the split layout it would be a third cell of the grid.
    expect(container.querySelector('.faq-split__layout .pe-item-add, dl .pe-item-add')).toBeNull();
  });
});
