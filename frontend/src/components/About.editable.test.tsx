import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import About from './About';
import { EditModeContext } from '../sections/EditModeContext';
import type { SectionProps } from '../sections/types';

const content = {
  sectionTitle: 'Wer',
  heading: 'Unser Weg',
  badge: 'Seit 2010',
  paragraphs: ['Absatz eins', 'Absatz zwei'],
  stats: [{ value: '7', label: 'Jahre' }, { value: '9', label: 'Kunden' }],
  button: { label: 'Schreiben', href: '#x' },
};

type Variant = SectionProps<'about'>['variant'];
const VARIANTS: Variant[] = ['default', 'editorial', 'statistics'];

// accessible name, position among the fields of that name, path, stored text
type Field = [string, number, string, string];
const SHARED: Field[] = [
  ['Abschnittstitel', 0, 'sectionTitle', 'Wer'],
  ['Überschrift', 0, 'heading', 'Unser Weg'],
  ['Absatz', 1, 'paragraphs.1', 'Absatz zwei'],
  ['Kennzahl', 0, 'stats.0.value', '7'],
  ['Bezeichnung', 1, 'stats.1.label', 'Kunden'],
];
const FIELDS: Record<Variant, Field[]> = {
  default: [...SHARED, ['Button', 0, 'button.label', 'Schreiben'], ['Badge', 0, 'badge', 'Seit 2010']],
  editorial: [...SHARED, ['Button', 0, 'button.label', 'Schreiben']],
  statistics: SHARED,
};
const FIELDS_OF_EMPTY_CONTENT: Record<Variant, string[]> = {
  default: ['Abschnittstitel', 'Überschrift', 'Badge'],
  editorial: ['Abschnittstitel', 'Überschrift'],
  statistics: ['Abschnittstitel', 'Überschrift'],
};

const onChange = jest.fn();
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <EditModeContext.Provider value={{ onChange }}>{children}</EditModeContext.Provider>
);
const renderEditing = (ui: React.ReactElement) => render(ui, { wrapper });
const addAll = () => screen.getAllByRole('button', { name: 'Hinzufügen' }).forEach((button) => fireEvent.click(button));

beforeEach(() => onChange.mockClear());

describe.each(VARIANTS)('about/%s inline editing', (variant) => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<About variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
  });

  it.each(FIELDS[variant])('reports a blur on "%s" %i as %s', (name, index, path, stored) => {
    renderEditing(<About variant={variant} content={content} />);
    const field = screen.getAllByRole('textbox', { name })[index];
    expect(field.textContent).toBe(stored);
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers the text fields it draws and both lists for empty content', () => {
    renderEditing(<About variant={variant} content={{}} />);
    const names = screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));
    expect(names).toEqual(FIELDS_OF_EMPTY_CONTENT[variant]);
    addAll();
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenCalledWith('paragraphs', ['']);
    expect(onChange).toHaveBeenCalledWith('stats', [{ value: '', label: '' }]);
  });

  it('adds and removes paragraphs and stats', () => {
    renderEditing(<About variant={variant} content={content} />);
    const remove = (text: string, item: string) =>
      fireEvent.click(within(screen.getByText(text).closest<HTMLElement>(item)!).getByRole('button', { name: 'Entfernen' }));
    remove('Absatz eins', 'p');
    expect(onChange).toHaveBeenLastCalledWith('paragraphs', ['Absatz zwei']);
    remove('Jahre', '.stat-item');
    expect(onChange).toHaveBeenLastCalledWith('stats', [content.stats[1]]);
    addAll();
    expect(onChange).toHaveBeenCalledWith('paragraphs', [...content.paragraphs, '']);
    expect(onChange).toHaveBeenCalledWith('stats', [...content.stats, { value: '', label: '' }]);
  });
});

describe('about button while editing', () => {
  it.each(['default', 'editorial'] as const)('%s: an empty label shows the fallback, and a blur writes nothing', (variant) => {
    renderEditing(<About variant={variant} content={{ button: { href: '#x' } }} />);
    const field = screen.getByRole('textbox', { name: 'Button' });
    expect(field.textContent).toBe('Mehr erfahren');
    fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows the fallback again after the label was cleared', () => {
    const { rerender } = renderEditing(<About variant="default" content={content} />);
    const field = screen.getByRole('textbox', { name: 'Button' });
    field.textContent = '';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledWith('button.label', '');
    rerender(<About variant="default" content={{ ...content, button: { href: '#x', label: '' } }} />);
    expect(field.textContent).toBe('Mehr erfahren');
  });

  it('default draws its button without a button object too, but offers no field that would create one', () => {
    const { container } = renderEditing(<About variant="default" content={{}} />);
    expect(container.querySelector('a.btn')).toHaveTextContent('Mehr erfahren');
    expect(screen.queryByRole('textbox', { name: 'Button' })).toBeNull();
  });
});
