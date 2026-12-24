import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Hero from './Hero';
import { EditModeContext } from '../sections/EditModeContext';
import type { SectionProps } from '../sections/types';

const content = {
  title: 'Eine Überschrift',
  subtitle: 'Eine Zeile darunter',
  buttons: { primary: { label: 'Los', href: '#a' }, secondary: { label: 'Mehr', href: '#b' } },
};

const VARIANTS: SectionProps<'hero'>['variant'][] = ['default', 'split', 'editorial', 'bento'];
const FIELDS = [
  ['Titel', 'title'],
  ['Untertitel', 'subtitle'],
  ['Erster Button', 'buttons.primary.label'],
  ['Zweiter Button', 'buttons.secondary.label'],
];

const onChange = jest.fn();
const renderEditing = (ui: React.ReactElement) =>
  render(<EditModeContext.Provider value={{ onChange }}>{ui}</EditModeContext.Provider>);

beforeEach(() => onChange.mockClear());

describe.each(VARIANTS)('hero/%s inline editing', (variant) => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<Hero variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable]')).toBeNull();
  });

  it.each(FIELDS)('reports a blur on "%s" as %s', (name, path) => {
    renderEditing(<Hero variant={variant} content={content} />);
    const field = screen.getByRole('textbox', { name });
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers a button that has a target but no label yet', () => {
    renderEditing(<Hero variant={variant} content={{ buttons: { primary: { href: '#a' }, secondary: { href: '#b' } } }} />);
    FIELDS.forEach(([name]) => expect(screen.getByRole('textbox', { name })).toBeInTheDocument());
  });

  it('offers title and subtitle for empty content, and no button the content does not have', () => {
    const { container } = renderEditing(<Hero variant={variant} content={{}} />);
    expect(screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'))).toEqual(['Titel', 'Untertitel']);
    expect(container.querySelector('.hero-buttons')).toBeNull();
  });
});
