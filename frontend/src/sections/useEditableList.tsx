import React, { useContext, useRef } from 'react';
import { EditModeContext } from './EditModeContext';

/**
 * The controls of a list of a section that the editor changes in place. The component puts them where they belong: nothing is
 * cloned or wrapped, so items that are links or buttons and split layouts stay what they are. `index` counts in all of `items`.
 * The controls of an item are a group named "<noun> <n> von <m>"; a list that names its noun names its add button with it, too.
 * After a move the same arrow at the item's new place takes the focus. A list that draws only some of its items passes `onMove`
 * to draw the item at that place.
 */
export function useEditableList<T>(
  path: string,
  items: readonly T[],
  newItem?: () => T,
  noun?: string,
): { controls: (index: number, onMove?: (to: number) => void) => React.ReactNode; add: React.ReactNode } {
  const editMode = useContext(EditModeContext);
  // The arrow to focus once the list is drawn again (`2↓`). The lists are keyed by position, so the focus would stay where it was.
  const toFocus = useRef('');
  if (!editMode) return { controls: () => null, add: null };

  const button = (label: string, text: string, next?: () => T[], props?: React.ComponentPropsWithRef<'button'>) => (
    <button
      type="button"
      aria-label={label}
      {...props}
      // A control changes the list and nothing else: it must not reach a link, a form or a click handler around it.
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (next) editMode.onChange(path, next());
      }}
    >
      {text}
    </button>
  );
  const swap = (a: number, b: number) => {
    const next = [...items];
    [next[a], next[b]] = [next[b], next[a]];
    return next;
  };
  // At an end the arrow is `aria-disabled`, not `disabled`: it has to keep the focus of the item that was just moved there.
  const arrow = (label: string, text: string, index: number, to: number, onMove?: (to: number) => void) => {
    const end = to < 0 || to >= items.length;
    const move = () => {
      toFocus.current = `${to}${text}`;
      onMove?.(to);
      return swap(index, to);
    };
    return button(label, text, end ? undefined : move, {
      'aria-disabled': end || undefined,
      ref: (element) => {
        if (element && toFocus.current === `${index}${text}`) {
          toFocus.current = '';
          element.focus();
        }
      },
    });
  };

  return {
    controls: (index, onMove) => (
      <span className="pe-item-controls" role="group" aria-label={`${noun ?? 'Eintrag'} ${index + 1} von ${items.length}`}>
        {arrow('Nach oben verschieben', '↑', index, index - 1, onMove)}
        {arrow('Nach unten verschieben', '↓', index, index + 1, onMove)}
        {button('Entfernen', '×', () => items.filter((_, i) => i !== index))}
      </span>
    ),
    add: newItem
      ? button(noun ? `Hinzufügen: ${noun}` : 'Hinzufügen', '+ Hinzufügen', () => [...items, newItem()], { className: 'pe-item-add' })
      : null,
  };
}
