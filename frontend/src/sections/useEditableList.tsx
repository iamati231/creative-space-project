import React, { useContext, useRef } from 'react';
import { flushSync } from 'react-dom';
import { ignoreHeldEnter } from '../utils/ignoreHeldEnter';
import { EditModeContext } from './EditModeContext';

/** Gives the focus to the heading of `section`, or to the section without one; focusable only while it has the focus. */
function focusHeadingOf(section: HTMLElement) {
  const target = section.querySelector<HTMLElement>('h2') ?? section;
  target.tabIndex = -1;
  target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
  target.focus();
}

/**
 * The controls of a list of a section that the editor changes in place. The component puts them where they belong: nothing is
 * cloned or wrapped, so items that are links or buttons and split layouts stay what they are. `index` counts in all of `items`.
 * The controls of an item are a group named "<noun> <n> von <m>"; a list that names its noun names its add button with it, too.
 * After a move the same arrow at the item's new place takes the focus. A list that draws only some of its items passes `onMove`
 * to draw the item at that place. After a removal the focus is on the group now at that place (the one before it after the last),
 * else on the add button, else on the section's heading: not on a button that a second Enter would press.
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
  // What is drawn at present, for the focus after a removal.
  const groups = useRef<(HTMLSpanElement | null)[]>([]);
  const addButton = useRef<HTMLButtonElement>(null);
  if (!editMode) return { controls: () => null, add: null };

  const button = (label: string, text: string, act?: (pressed: HTMLButtonElement) => void, props?: React.ComponentPropsWithRef<'button'>) => (
    <button
      type="button"
      aria-label={label}
      {...props}
      onKeyDown={ignoreHeldEnter}
      // A control changes the list and nothing else: it must not reach a link, a form or a click handler around it.
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        act?.(event.currentTarget);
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
      editMode.onChange(path, swap(index, to));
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
  const remove = (index: number, pressed: HTMLButtonElement) => {
    const section = pressed.closest('section');
    // Drawn at once, so that the focus can go to what is there afterwards.
    flushSync(() => editMode.onChange(path, items.filter((_, i) => i !== index)));
    const target = groups.current[Math.min(index, items.length - 2)] ?? addButton.current;
    if (target) target.focus();
    else if (section) focusHeadingOf(section);
  };

  return {
    controls: (index, onMove) => (
      <span
        className="pe-item-controls"
        role="group"
        aria-label={`${noun ?? 'Eintrag'} ${index + 1} von ${items.length}`}
        tabIndex={-1}
        ref={(element) => { groups.current[index] = element; }}
        // The sections have key handlers of their own around their items (slider).
        onKeyDown={(event) => event.stopPropagation()}
      >
        {arrow('Nach oben verschieben', '↑', index, index - 1, onMove)}
        {arrow('Nach unten verschieben', '↓', index, index + 1, onMove)}
        {button('Entfernen', '×', (pressed) => remove(index, pressed))}
      </span>
    ),
    add: newItem
      ? button(noun ? `Hinzufügen: ${noun}` : 'Hinzufügen', '+ Hinzufügen', () => editMode.onChange(path, [...items, newItem()]), {
          className: 'pe-item-add',
          ref: addButton,
        })
      : null,
  };
}
