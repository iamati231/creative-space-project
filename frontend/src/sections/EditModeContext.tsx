import { createContext, useContext } from 'react';

export interface EditModeContextValue {
  onChange(path: string, value: unknown): void;
}

/** Provided by the editor only: without it a section renders as it does on the site. */
export const EditModeContext = createContext<EditModeContextValue | null>(null);

export function useEditing(): boolean {
  return useContext(EditModeContext) !== null;
}
