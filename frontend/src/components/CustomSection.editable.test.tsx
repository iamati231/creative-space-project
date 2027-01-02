import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import CustomSection from './CustomSection';
import { EditModeContext } from '../sections/EditModeContext';
import type { SectionProps } from '../sections/types';

const FALLBACK = 'Diese Sektion kann im Page Builder bearbeitet werden.';
const textContent = { title: 'Abschnitt', heading: 'Kopf', text: 'Fließtext', button: { label: 'Los', href: '#x' } };
const cardsContent = {
  title: 'Sammlung',
  heading: 'Kopf',
  cards: [{ title: 'Eins', text: 'Erste', image: '/img/a.jpg' }, { title: 'Zwei', text: 'Zweite' }],
};
const NEW_CARD = { title: '', text: '' };

type Variant = SectionProps<'custom'>['variant'];
const VARIANTS: [Variant, SectionProps<'custom'>['content']][] = [['text', textContent], ['cards', cardsContent]];
// variant, accessible name, position among the fields of that name, path, stored text, content
const FIELDS: [Variant, string, number, string, string, SectionProps<'custom'>['content']][] = [
  ['text', 'Abschnittstitel', 0, 'title', 'Abschnitt', textContent],
  ['text', 'Überschrift', 0, 'heading', 'Kopf', textContent],
  ['text', 'Textinhalt', 0, 'text', 'Fließtext', textContent],
  ['text', 'Button', 0, 'button.label', 'Los', textContent],
  ['cards', 'Abschnittstitel', 0, 'title', 'Sammlung', cardsContent],
  ['cards', 'Überschrift', 0, 'heading', 'Kopf', cardsContent],
  ['cards', 'Kartentitel', 0, 'cards.0.title', 'Eins', cardsContent],
  ['cards', 'Kartentext', 1, 'cards.1.text', 'Zweite', cardsContent],
];

const onChange = jest.fn();
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <EditModeContext.Provider value={{ onChange }}>{children}</EditModeContext.Provider>
);
const renderEditing = (ui: React.ReactElement) => render(ui, { wrapper });
const fieldNames = () => screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));

beforeEach(() => onChange.mockClear());

it.each(VARIANTS)('custom/%s adds nothing editable with editing off', (variant, content) => {
  const { container } = render(<CustomSection variant={variant} content={content} />);
  expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
});

it.each(FIELDS)('custom/%s reports a blur on "%s" %i as %s', (variant, name, index, path, stored, content) => {
  renderEditing(<CustomSection variant={variant} content={content} />);
  const field = screen.getAllByRole('textbox', { name })[index];
  expect(field.textContent).toBe(stored);
  field.textContent = 'Neu';
  fireEvent.blur(field);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith(path, 'Neu');
});

describe('custom/text while editing', () => {
  it('offers every text field for empty content, and no button the content does not have', () => {
    const { container } = renderEditing(<CustomSection variant="text" content={{}} />);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Überschrift', 'Textinhalt']);
    expect(container.querySelector('a.btn')).toBeNull();
  });

  it('shows the fallback for an empty text, and again after it was cleared; an untouched blur writes nothing', () => {
    const { rerender } = renderEditing(<CustomSection variant="text" content={{}} />);
    const text = () => screen.getByRole('textbox', { name: 'Textinhalt' });
    const clear = () => {
      const field = text();
      field.textContent = '';
      fireEvent.blur(field);
      expect(onChange).toHaveBeenLastCalledWith('text', '');
    };
    expect(text().textContent).toBe(FALLBACK);
    fireEvent.blur(text());
    expect(onChange).not.toHaveBeenCalled();

    rerender(<CustomSection variant="text" content={{ text: 'Eigener Text' }} />);
    clear();
    rerender(<CustomSection variant="text" content={{ text: '' }} />);
    expect(text().textContent).toBe(FALLBACK);
    clear(); // the stored text is empty already, so the state does not change
    expect(text().textContent).toBe(FALLBACK);
  });

  it('has a target field for the button, outside the link', () => {
    const { container } = renderEditing(<CustomSection variant="text" content={textContent} />);
    const target = screen.getByRole('textbox', { name: 'Ziel: Button' });
    expect(target).toHaveValue('#x');
    expect(container.querySelector('a .pe-link-target')).toBeNull();
    fireEvent.change(target, { target: { value: '/mehr' } });
    expect(onChange).toHaveBeenCalledWith('button.href', '/mehr');
  });

  it('says where a button without a target leads on the site', () => {
    const empty = { button: { label: 'Mehr', href: '' } };
    const site = render(<CustomSection variant="text" content={empty} />);
    expect(site.container.querySelector('a.btn')).toHaveAttribute('href', '#contact');
    site.unmount();
    renderEditing(<CustomSection variant="text" content={empty} />);
    expect(screen.getByRole('textbox', { name: 'Ziel: Button' })).toHaveAccessibleDescription('Ohne Ziel führt der Button zu #contact.');
  });

  it('keeps a button whose label was cleared, which the site does not draw', () => {
    const content = { button: { label: '', href: '#x' } };
    const { container } = render(<CustomSection variant="text" content={content} />);
    expect(container.querySelector('a.btn')).toBeNull();
    renderEditing(<CustomSection variant="text" content={content} />);
    expect(screen.getByRole('textbox', { name: 'Button' })).toBeEmptyDOMElement();
  });

  it('shows the heading trimmed, as the site does, and an untouched blur does not rewrite it', () => {
    renderEditing(<CustomSection variant="text" content={{ heading: '  Kopf  ' }} />);
    const field = screen.getByRole('textbox', { name: 'Überschrift' });
    expect(field.textContent).toBe('Kopf');
    fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('custom/cards while editing', () => {
  const add = () => fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));

  it('offers the title, the heading and a first card for empty content', () => {
    renderEditing(<CustomSection variant="cards" content={{}} />);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Überschrift']);
    add();
    expect(onChange).toHaveBeenCalledWith('cards', [NEW_CARD]);
  });

  it('draws no button in the cards layout, and no target field', () => {
    renderEditing(<CustomSection variant="cards" content={{ ...cardsContent, button: { href: '#x' } }} />);
    expect(screen.queryByRole('textbox', { name: 'Ziel: Button' })).toBeNull();
  });

  it('offers both text fields of a card that is still empty', () => {
    renderEditing(<CustomSection variant="cards" content={{ cards: [NEW_CARD] }} />);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Überschrift', 'Kartentitel', 'Kartentext']);
  });

  it('adds, removes and moves cards with controls inside the card', () => {
    renderEditing(<CustomSection variant="cards" content={cardsContent} />);
    const [first, second] = cardsContent.cards;
    const card = within(screen.getByText('Eins').closest<HTMLElement>('.custom-card')!);
    fireEvent.click(card.getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('cards', [second]);
    fireEvent.click(card.getByRole('button', { name: 'Nach unten verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('cards', [second, first]);
    add();
    expect(onChange).toHaveBeenLastCalledWith('cards', [first, second, NEW_CARD]);
  });
});
