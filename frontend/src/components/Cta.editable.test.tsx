import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Cta from './Cta';
import { renderEditing } from '../sections/editingTestUtils';

const content = { sectionTitle: 'Los', heading: 'Bereit', text: 'Melden', button: { label: 'Schreiben', href: '#x' } };
// accessible name, path, stored text
const FIELDS = [
  ['Abschnittstitel', 'sectionTitle', 'Los'],
  ['Überschrift', 'heading', 'Bereit'],
  ['Textinhalt', 'text', 'Melden'],
  ['Button', 'button.label', 'Schreiben'],
];

const onChange = jest.fn();
const fieldNames = () => screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));

beforeEach(() => onChange.mockClear());

describe('cta inline editing', () => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<Cta variant="default" content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
  });

  it.each(FIELDS)('reports a blur on "%s" as %s', (name, path, stored) => {
    renderEditing(<Cta variant="default" content={content} />, onChange);
    const field = screen.getByRole('textbox', { name });
    expect(field.textContent).toBe(stored);
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers every text field for empty content, and no button the content does not have', () => {
    const { container } = renderEditing(<Cta variant="default" content={{}} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Überschrift', 'Textinhalt']);
    expect(container.querySelector('a.btn')).toBeNull();
  });

  // The site does not draw a button without a target; in the editor it stays, or a cleared target could not be typed again.
  it('draws a button without a link target in the editor only', () => {
    const content = { button: { label: 'Schreiben', href: '' } };
    const site = render(<Cta variant="default" content={content} />);
    expect(site.container.querySelector('a.btn')).toBeNull();
    site.unmount();
    const { container } = renderEditing(<Cta variant="default" content={content} />, onChange);
    expect(container.querySelector('a.btn')).not.toBeNull();
    expect(screen.getByRole('textbox', { name: 'Ziel: Button' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Ziel: Button' })).toHaveAccessibleDescription('Ohne Ziel wird der Button auf der Seite nicht angezeigt.');
  });

  it('has a target field for its button, outside the link', () => {
    const { container } = renderEditing(<Cta variant="default" content={content} />, onChange);
    const target = screen.getByRole('textbox', { name: 'Ziel: Button' });
    expect(target).toHaveValue('#x');
    expect(container.querySelector('a .pe-link-target')).toBeNull();
    fireEvent.change(target, { target: { value: '/kontakt' } });
    expect(onChange).toHaveBeenCalledWith('button.href', '/kontakt');
  });

  it('shows the target for an empty label: an untouched blur writes nothing, a cleared label shows it again', () => {
    const { rerender } = renderEditing(<Cta variant="default" content={{ button: { href: '#x' } }} />, onChange);
    const button = () => screen.getByRole('textbox', { name: 'Button' });
    expect(button().textContent).toBe('#x');
    fireEvent.blur(button());
    expect(onChange).not.toHaveBeenCalled();

    rerender(<Cta variant="default" content={content} />);
    button().textContent = '';
    fireEvent.blur(button());
    expect(onChange).toHaveBeenCalledWith('button.label', '');
    rerender(<Cta variant="default" content={{ button: { href: '#x', label: '' } }} />);
    expect(button().textContent).toBe('#x');
  });
});
