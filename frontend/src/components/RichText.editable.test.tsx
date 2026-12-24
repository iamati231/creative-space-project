import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import RichText from './RichText';
import { renderEditing } from '../sections/editingTestUtils';

const content = { sectionTitle: 'Notiz', content: 'Erste Zeile\nZweite Zeile' };
// accessible name, path, stored text
const FIELDS = [
  ['Abschnittstitel', 'sectionTitle', content.sectionTitle],
  ['Textinhalt', 'content', content.content],
];

const onChange = jest.fn();

beforeEach(() => onChange.mockClear());

describe('rich-text inline editing', () => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<RichText variant="default" content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
  });

  it.each(FIELDS)('reports a blur on "%s" as %s', (name, path, stored) => {
    renderEditing(<RichText variant="default" content={content} />, onChange);
    const field = screen.getByRole('textbox', { name });
    expect(field.textContent).toBe(stored);
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('keeps line breaks in the body, as the site does, and none in the title', () => {
    renderEditing(<RichText variant="default" content={content} />, onChange);
    expect(screen.getByRole('textbox', { name: 'Abschnittstitel' })).toHaveAttribute('aria-multiline', 'false');
    const body = screen.getByRole('textbox', { name: 'Textinhalt' });
    expect(body).toHaveAttribute('aria-multiline', 'true');
    body.textContent = 'Eins\nZwei';
    fireEvent.blur(body);
    expect(onChange).toHaveBeenCalledWith('content', 'Eins\nZwei');
  });

  it('offers both fields for empty content', () => {
    renderEditing(<RichText variant="default" content={{}} />, onChange);
    const names = screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));
    expect(names).toEqual(['Abschnittstitel', 'Textinhalt']);
  });
});
