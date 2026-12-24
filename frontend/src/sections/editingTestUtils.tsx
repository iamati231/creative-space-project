import React from 'react';
import { render } from '@testing-library/react';
import { EditModeContext } from './EditModeContext';
import type { EditModeContextValue } from './EditModeContext';

/** Renders a section as the editor does, with inline editing on. */
export function renderEditing(ui: React.ReactElement, onChange: EditModeContextValue['onChange']) {
  // As a wrapper and not around `ui`, so that a `rerender` keeps editing on.
  return render(ui, {
    wrapper: ({ children }) => <EditModeContext.Provider value={{ onChange }}>{children}</EditModeContext.Provider>,
  });
}
