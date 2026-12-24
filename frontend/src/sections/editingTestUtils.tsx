import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { EditModeContext } from './EditModeContext';
import type { EditModeContextValue } from './EditModeContext';

/** Renders a section as the editor does, with inline editing on. */
export function renderEditing(ui: React.ReactElement, onChange: EditModeContextValue['onChange']) {
  // As a wrapper and not around `ui`, so that a `rerender` keeps editing on.
  return render(ui, {
    wrapper: ({ children }) => <EditModeContext.Provider value={{ onChange }}>{children}</EditModeContext.Provider>,
  });
}

/** The accessible names of all editable fields, in reading order. The inputs of a form are textboxes too, and are left out. */
export const fieldNames = () =>
  screen.getAllByRole('textbox').filter((field) => field.hasAttribute('data-editable')).map((field) => field.getAttribute('aria-label'));

/** Leaves a field with other text, as after typing in it. */
export function setTextAndBlur(field: HTMLElement, text: string) {
  field.textContent = text;
  fireEvent.blur(field);
}

/** jsdom lays nothing out: the sections of a sortable preview get places, one below the other. Restore it after the test. */
export function stackSectionRects() {
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const wrapper = this.closest('.pe-section');
    const top = wrapper ? Array.from(document.querySelectorAll('.pe-section')).indexOf(wrapper) * 100 : 0;
    return { top, bottom: top + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: top, toJSON: () => null };
  });
}

/** Space on `target` picks a section up, then come `codes`: the arrows move it, Space drops it, Escape cancels. */
export async function pressToDrag(target: HTMLElement, ...codes: string[]) {
  const press = async (element: HTMLElement, code: string) => {
    fireEvent.keyDown(element, { code });
    // dnd-kit listens for the next key only after a tick.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
  };
  await press(target, 'Space');
  // To the body and not to `target`: a field keeps its keys to itself.
  for (const code of codes) await press(document.body, code);
}
