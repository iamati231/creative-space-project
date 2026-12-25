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

/**
 * jsdom lays nothing out: the sections of a sortable preview get places, one below the other, `heights` tall (else 100). Restore it
 * after the test.
 */
export function stackSectionRects(heights: number[] = []) {
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const wrapper = this.closest('.pe-section');
    const index = wrapper ? Array.from(document.querySelectorAll('.pe-section')).indexOf(wrapper) : 0;
    let top = 0;
    for (let i = 0; i < index; i++) top += heights[i] ?? 100;
    const height = heights[index] ?? 100;
    return { top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON: () => null };
  });
}

/** One key of a keyboard drag. dnd-kit listens for the next one only after a tick. */
export async function pressKey(element: HTMLElement, code: string) {
  fireEvent.keyDown(element, { code });
  await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
}

/** Space on `target` picks a section up, then come `codes`: the arrows move it, Space drops it, Escape cancels. */
export async function pressToDrag(target: HTMLElement, ...codes: string[]) {
  await pressKey(target, 'Space');
  // To the body and not to `target`: a field keeps its keys to itself.
  for (const code of codes) await pressKey(document.body, code);
}
