import React, { useContext } from 'react';
import { EditModeContext } from './EditModeContext';

/**
 * The controls of a list of a section that the editor changes in place. The component puts them where they belong: nothing is
 * cloned or wrapped, so items that are links or buttons and split layouts stay what they are. `index` counts in all of `items`.
 */
export function useEditableList<T>(
  path: string,
  items: readonly T[],
  newItem?: () => T,
): { controls: (index: number) => React.ReactNode; add: React.ReactNode } {
  const editMode = useContext(EditModeContext);
  if (!editMode) return { controls: () => null, add: null };

  const button = (label: string, text: string, next: () => T[], props?: { disabled?: boolean; className?: string }) => (
    <button
      type="button"
      aria-label={label}
      {...props}
      // A control changes the list and nothing else: it must not reach a link, a form or a click handler around it.
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        editMode.onChange(path, next());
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

  return {
    controls: (index) => (
      <span className="pe-item-controls">
        {button('Nach oben verschieben', '↑', () => swap(index, index - 1), { disabled: index === 0 })}
        {button('Nach unten verschieben', '↓', () => swap(index, index + 1), { disabled: index === items.length - 1 })}
        {button('Entfernen', '×', () => items.filter((_, i) => i !== index))}
      </span>
    ),
    add: newItem ? button('Hinzufügen', '+ Hinzufügen', () => [...items, newItem()], { className: 'pe-item-add' }) : null,
  };
}
