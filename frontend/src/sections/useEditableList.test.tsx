import React, { useState } from 'react';
import fs from 'fs';
import path from 'path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { EditModeContext } from './EditModeContext';
import { useEditableList } from './useEditableList';

const { findRuleBody } = require('../utils/cssRules');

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
          // Keyed by position, as the lists of the sections are.
          <li key={i}>
            {item}
            {list.controls(i)}
          </li>
        ))}
      </ul>
      {list.add}
    </>
  );
}

/** The first item stands apart from the others, as in the featured layouts. */
function Split({ items }: { items: string[] }) {
  const list = useEditableList('items', items);
  return (
    <>
      <div>
        {items[0]}
        {list.controls(0)}
      </div>
      <ul>
        {items.slice(1).map((item, i) => (
          <li key={i}>
            {item}
            {list.controls(i + 1)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Draws a change again, as the editor does. */
function Editor({ draw, start = ['a', 'b', 'c'] }: { draw: (items: string[]) => React.ReactNode; start?: string[] }) {
  const [items, setItems] = useState(start);
  return <EditModeContext.Provider value={{ onChange: (_, value) => setItems(value as string[]) }}>{draw(items)}</EditModeContext.Provider>;
}

const UP = 'Nach oben verschieben';
const DOWN = 'Nach unten verschieben';
const byName = (name: string) => screen.getAllByRole('button', { name });
const buttonOf = (item: string, name: string) => within(screen.getByText(item)).getByRole('button', { name });
/** As a key press does it: a click alone does not focus in jsdom. */
const press = (button: Element) => {
  (button as HTMLElement).focus();
  fireEvent.click(button);
};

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

  it('names each group of controls after its item and its place; the noun is "Eintrag" unless the component says otherwise', () => {
    function Named() {
      const list = useEditableList('items', ['a', 'b'], () => 'neu', 'Absatz');
      return (
        <>
          {list.controls(0)}
          {list.controls(1)}
          {list.add}
        </>
      );
    }
    const { unmount } = renderEditing(<List items={['a', 'b']} newItem={() => 'neu'} />);
    expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['Eintrag 1 von 2', 'Eintrag 2 von 2']);
    expect(within(screen.getByRole('group', { name: 'Eintrag 2 von 2' })).getAllByRole('button')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Hinzufügen' })).toBeInTheDocument();
    unmount();

    renderEditing(<Named />);
    expect(screen.getByRole('group', { name: 'Absatz 2 von 2' })).toBeInTheDocument();
    // The visible text stays: the name says what it adds.
    expect(screen.getByRole('button', { name: 'Hinzufügen: Absatz' })).toHaveTextContent('+ Hinzufügen');
  });

  it('Entfernen calls onChange with the items without that one', () => {
    renderEditing(<List items={['a', 'b', 'c']} />);
    fireEvent.click(byName('Entfernen')[1]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('items', ['a', 'c']);
  });

  it('move buttons swap neighbours; at the ends they are aria-disabled and do nothing', () => {
    const items = ['a', 'b', 'c'];
    renderEditing(<List items={items} />);
    const up = byName(UP);
    const down = byName(DOWN);
    [up[0], down[2]].forEach((button) => {
      expect(button).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(button);
    });
    expect(onChange).not.toHaveBeenCalled();
    [up[1], up[2], down[0], down[1]].forEach((button) => expect(button).not.toHaveAttribute('aria-disabled'));
    // Not `disabled`: an end button has to take the focus of the item that moves there.
    screen.getAllByRole('button').forEach((button) => expect(button).toBeEnabled());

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
    // The end buttons too: they change nothing, but their click must not get out either.
    const buttons = screen.getAllByRole('button');
    buttons.forEach((button) => expect(fireEvent.click(button)).toBe(false));
    expect(onChange).toHaveBeenCalledTimes(buttons.filter((button) => !button.hasAttribute('aria-disabled')).length);
    expect(outer).not.toHaveBeenCalled();
  });

  it.each([
    [UP, 'c', 'a,c,b', 'c,a,b'],
    [DOWN, 'a', 'b,a,c', 'b,c,a'],
  ])('"%s": the focus goes with the item, also into the end place', (name, moved, once, twice) => {
    render(<Editor draw={(items) => <List items={items} />} />);
    const order = () => screen.getAllByRole('listitem').map((li) => li.firstChild!.textContent).join();

    press(buttonOf(moved, name));
    expect(order()).toBe(once);
    expect(buttonOf(moved, name)).toHaveFocus();

    press(document.activeElement!);
    expect(order()).toBe(twice);
    expect(buttonOf(moved, name)).toHaveFocus();
    expect(buttonOf(moved, name)).toHaveAttribute('aria-disabled', 'true');

    press(document.activeElement!);
    expect(order()).toBe(twice);
    expect(buttonOf(moved, name)).toHaveFocus();
  });

  // Each repeat of a held Enter is a click on the button that then has the focus.
  it('a held Enter does nothing on any button, a first Enter does', () => {
    renderEditing(<List items={['a', 'b']} newItem={() => 'neu'} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(7);
    buttons.forEach((button) => {
      expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
      expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    });
  });

  it('after "Entfernen" the focus is on the controls of the item now at that place, or before it after the last: no button', () => {
    render(<Editor draw={(items) => <List items={items} />} />);
    const groupAt = (name: string) => screen.getByRole('group', { name });

    press(buttonOf('b', 'Entfernen'));
    expect(groupAt('Eintrag 2 von 2')).toHaveFocus();
    expect(groupAt('Eintrag 2 von 2')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText('c')).toContainElement(document.activeElement as HTMLElement);

    press(buttonOf('c', 'Entfernen'));
    expect(groupAt('Eintrag 1 von 1')).toHaveFocus();
  });

  it('after the last item is removed, the focus is on "+ Hinzufügen"', () => {
    render(<Editor start={['a']} draw={(items) => <List items={items} newItem={() => 'neu'} />} />);

    press(screen.getByRole('button', { name: 'Entfernen' }));

    expect(screen.getByRole('button', { name: 'Hinzufügen' })).toHaveFocus();
  });

  it('with no add button, the focus is on the heading of the section, focusable only while it has it', () => {
    render(
      <Editor
        start={['a']}
        draw={(items) => (
          <section>
            <h2>Titel</h2>
            <List items={items} />
          </section>
        )}
      />,
    );

    press(screen.getByRole('button', { name: 'Entfernen' }));
    const heading = screen.getByRole('heading', { name: 'Titel' });

    expect(heading).toHaveFocus();
    heading.blur();
    expect(heading).not.toHaveAttribute('tabindex');
  });

  it('with neither add button nor heading, the focus is on the section itself', () => {
    const { container } = render(
      <Editor
        start={['a']}
        draw={(items) => (
          <section>
            <List items={items} />
          </section>
        )}
      />,
    );

    press(screen.getByRole('button', { name: 'Entfernen' }));

    expect(container.querySelector('section')).toHaveFocus();
  });

  // `opacity` would fade the focus ring of the focused end arrow with it.
  it('the editor draws an end arrow disabled by its colour, one that forced colours keep', () => {
    const css = fs.readFileSync(path.join(__dirname, '../components/admin/PageEditor.css'), 'utf8');
    const body = findRuleBody(css, ":where(.admin-layout) .pe-item-controls button[aria-disabled='true']");
    expect(body).toMatch(/color:\s*GrayText/);
    expect(body).not.toMatch(/opacity|outline/);
  });

  it('the focus goes with an item from one part of a layout to another', () => {
    render(<Editor draw={(items) => <Split items={items} />} />);

    press(buttonOf('b', UP));
    expect(screen.getByText('b').tagName).toBe('DIV');
    expect(buttonOf('b', UP)).toHaveFocus();

    press(buttonOf('b', DOWN));
    expect(screen.getByText('b').tagName).toBe('LI');
    expect(buttonOf('b', DOWN)).toHaveFocus();
  });
});
