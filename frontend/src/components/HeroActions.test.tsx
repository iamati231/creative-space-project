/**
 * The buttons of a hero (#35): one component for all four layouts. Their size and arrangement are CSS and are measured in the
 * browser (hero-actions.spec.ts); what is pinned here is what is drawn: which buttons, with which target, and when none.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import HeroActions from './HeroActions';
import { EditModeContext } from '../sections/EditModeContext';
import { fieldNames, renderEditing } from '../sections/editingTestUtils';

const both = { primary: { label: 'Kontakt', href: '#contact' }, secondary: { label: 'Arbeiten', href: '#portfolio' } };

describe('HeroActions', () => {
  it('draws the primary and the secondary button, each a link to its target, in this order', () => {
    const { container } = render(<HeroActions {...both} />);
    const links = Array.from(container.querySelectorAll('.hero-buttons > a'));
    expect(links.map((a) => a.textContent)).toEqual(['Kontakt', 'Arbeiten']);
    expect(links.map((a) => a.className)).toEqual(['btn btn-primary', 'btn btn-secondary']);
    expect(screen.getByRole('link', { name: 'Kontakt' })).toHaveAttribute('href', '#contact');
    expect(screen.getByRole('link', { name: 'Arbeiten' })).toHaveAttribute('href', '#portfolio');
  });

  it('puts the icon in front of the label, and the icon is not read out', () => {
    const { container } = render(<HeroActions {...both} />);
    const [primary, secondary] = Array.from(container.querySelectorAll('.hero-buttons > a'));
    expect(primary.firstElementChild).toHaveClass('fas', 'fa-paper-plane');
    expect(secondary.firstElementChild).toHaveClass('fas', 'fa-eye');
    // Both icons are decoration: the label beside each of them says all there is to say. Every icon of the buttons, not only these two.
    const icons = Array.from(container.querySelectorAll('.hero-buttons i'));
    expect(icons).toHaveLength(2);
    icons.forEach((icon) => expect(icon).toHaveAttribute('aria-hidden', 'true'));
    // The names are the labels alone, and nothing that is read out is hidden: not the links, not the labels.
    expect(screen.getByRole('link', { name: 'Kontakt' })).toHaveAccessibleName('Kontakt');
    expect(screen.getByRole('link', { name: 'Arbeiten' })).toHaveAccessibleName('Arbeiten');
    container.querySelectorAll('.hero-buttons > a').forEach((link) => expect(link).not.toHaveAttribute('aria-hidden'));
  });

  it.each([
    ['javascript:alert(1)', 'a script'],
    ['data:text/html,<script>alert(1)</script>', 'a data URL'],
    [' javascript:alert(1)', 'a script behind a space'],
  ])('draws no target for %s (%s): an anchor without href is no link', (href) => {
    render(<HeroActions primary={{ label: 'Alpha', href }} secondary={{ label: 'Beta', href }} />);
    expect(screen.getByText('Alpha').closest('a')).not.toHaveAttribute('href');
    expect(screen.getByText('Beta').closest('a')).not.toHaveAttribute('href');
  });

  it('draws only the button that has a label: an outlined pill with nothing in it is no call to action', () => {
    const { container, rerender } = render(<HeroActions primary={both.primary} secondary={{ href: '#x' }} />);
    expect(container.querySelectorAll('.hero-buttons > a')).toHaveLength(1);
    expect(container.querySelector('.btn-secondary')).toBeNull();

    rerender(<HeroActions primary={{ label: '', href: '#x' }} secondary={both.secondary} />);
    expect(container.querySelectorAll('.hero-buttons > a')).toHaveLength(1);
    expect(container.querySelector('.btn-primary')).toBeNull();
    expect(screen.getByText('Arbeiten')).toBeInTheDocument();
  });

  it.each([
    ['no buttons at all', {}],
    ['both buttons without a label', { primary: { href: '#a' }, secondary: { label: '' } }],
  ])('draws nothing, not even an empty wrapper, for %s', (_name, props) => {
    const { container } = render(<HeroActions {...props} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps a button with a cleared label editable in the editor, and does not draw it outside', () => {
    const cleared = <HeroActions primary={{ label: '' }} secondary={{ label: '' }} />;
    const { container, rerender } = render(<EditModeContext.Provider value={{ onChange: jest.fn() }}>{cleared}</EditModeContext.Provider>);
    expect(fieldNames()).toEqual(['Erster Button', 'Zweiter Button']);

    rerender(cleared);
    expect(container).toBeEmptyDOMElement();
  });

  it('has a target field per button in the editor, outside the row and its links', () => {
    const onChange = jest.fn();
    const { container } = renderEditing(<HeroActions {...both} />, onChange);
    expect(screen.getByRole('textbox', { name: 'Ziel: Erster Button' })).toHaveValue('#contact');
    const second = screen.getByRole('textbox', { name: 'Ziel: Zweiter Button' });
    expect(second).toHaveValue('#portfolio');
    // Not in the row, whose grid draws every child as a button, and not inside a link.
    expect(container.querySelector('.hero-buttons .pe-link-target, a .pe-link-target')).toBeNull();
    fireEvent.change(second, { target: { value: '/arbeiten' } });
    expect(onChange).toHaveBeenCalledWith('buttons.secondary.href', '/arbeiten');
  });

  it('says that a button without a target leads nowhere', () => {
    renderEditing(<HeroActions primary={{ label: 'A', href: '' }} secondary={{ label: 'B' }} />, jest.fn());
    for (const name of ['Erster Button', 'Zweiter Button']) {
      expect(screen.getByRole('textbox', { name: `Ziel: ${name}` })).toHaveAccessibleDescription('Ohne Ziel führt der Button nirgendwohin.');
    }
  });

  it('has no target field for a button the content does not have', () => {
    renderEditing(<HeroActions primary={both.primary} />, jest.fn());
    expect(screen.getByRole('textbox', { name: 'Ziel: Erster Button' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Ziel: Zweiter Button' })).toBeNull();
  });
});
