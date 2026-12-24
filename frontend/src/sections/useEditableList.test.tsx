import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { EditModeContext } from './EditModeContext';
import { useEditableList } from './useEditableList';

const onChange = jest.fn();
const renderEditing = (ui: React.ReactElement) =>
  render(<EditModeContext.Provider value={{ onChange }}>{ui}</EditModeContext.Provider>);

beforeEach(() => onChange.mockClear());

function List({ items, newItem }: { items: string[]; newItem?: () => string }) {
  const list = useEditableList('items', items, newItem);
  return (
    <>
      <ul>
        {items.map((item, i) => (
          <li key={item}>
            {item}
            {list.controls(i)}
          </li>
        ))}
      </ul>
      {list.add}
    </>
  );
}

const byName = (name: string) => screen.getAllByRole('button', { name });

describe('useEditableList', () => {
  it('no context: exactly the items, no buttons', () => {
    const { container } = render(<List items={['a', 'b']} newItem={() => 'neu'} />);
    expect(container.innerHTML).toBe('<ul><li>a</li><li>b</li></ul>');
  });

  it('gives every item its own group of three buttons that do not submit a form', () => {
    const { container } = renderEditing(<List items={['a', 'b']} />);
    expect(container.querySelectorAll('li > span.pe-item-controls')).toHaveLength(2);
    expect(screen.getAllByRole('button')).toHaveLength(6);
    screen.getAllByRole('button').forEach((button) => expect(button).toHaveAttribute('type', 'button'));
  });

  it('Entfernen calls onChange with the items without that one', () => {
    renderEditing(<List items={['a', 'b', 'c']} />);
    fireEvent.click(byName('Entfernen')[1]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('items', ['a', 'c']);
  });

  it('move buttons swap neighbours and are disabled at the ends', () => {
    const items = ['a', 'b', 'c'];
    renderEditing(<List items={items} />);
    const up = byName('Nach oben verschieben');
    const down = byName('Nach unten verschieben');
    expect(up[0]).toBeDisabled();
    expect(down[2]).toBeDisabled();
    [up[1], up[2], down[0], down[1]].forEach((button) => expect(button).toBeEnabled());

    fireEvent.click(up[1]);
    expect(onChange).toHaveBeenLastCalledWith('items', ['b', 'a', 'c']);
    fireEvent.click(down[1]);
    expect(onChange).toHaveBeenLastCalledWith('items', ['a', 'c', 'b']);
    expect(items).toEqual(['a', 'b', 'c']);
  });

  it('Hinzufügen appends newItem()', () => {
    renderEditing(<List items={['a']} newItem={() => 'neu'} />);
    const add = screen.getByRole('button', { name: 'Hinzufügen' });
    // The editor's CSS finds the button by this class: it sits outside the .pe-item-controls of the items.
    expect(add).toHaveClass('pe-item-add');
    fireEvent.click(add);
    expect(onChange).toHaveBeenCalledWith('items', ['a', 'neu']);
  });

  it('no newItem, no add button', () => {
    renderEditing(<List items={['a']} />);
    expect(screen.queryByRole('button', { name: 'Hinzufügen' })).toBeNull();
  });

  it('zero items still show Hinzufügen', () => {
    renderEditing(<List items={[]} newItem={() => 'neu'} />);
    expect(screen.getByRole('button', { name: 'Hinzufügen' })).toHaveAttribute('type', 'button');
  });

  it('a control click is swallowed, so a link around the list is not followed', () => {
    const outer = jest.fn();
    renderEditing(
      <a href="#x" onClick={outer}>
        <List items={['a', 'b']} newItem={() => 'neu'} />
      </a>,
    );
    const enabled = screen.getAllByRole('button').filter((button) => !button.hasAttribute('disabled'));
    enabled.forEach((button) => expect(fireEvent.click(button)).toBe(false));
    expect(onChange).toHaveBeenCalledTimes(enabled.length);
    expect(outer).not.toHaveBeenCalled();
  });
});
