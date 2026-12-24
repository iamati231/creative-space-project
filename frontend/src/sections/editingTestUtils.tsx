import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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
