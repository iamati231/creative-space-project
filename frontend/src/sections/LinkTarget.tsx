import React, { useContext, useId, useState } from 'react';
import { safeHref } from '../utils/safeUrl';
import { EditModeContext } from './EditModeContext';

interface LinkTargetProps {
  path: string;
  value?: string;
  /** What the link is to the user, in German: the field is named "Ziel: <name>". */
  name: string;
}

/**
 * The target of a link of a section, in a field of its own below the link. Outside the editor it adds no element: the site's markup stays
 * as it was. Every change is reported at once, also a target the site would not follow: the field says so, and the save refuses it.
 */
export function LinkTarget({ path, value = '', name }: LinkTargetProps) {
  const editMode = useContext(EditModeContext);
  const errorId = useId();
  const [focused, setFocused] = useState(false);
  if (!editMode) return null;

  const invalid = value !== '' && !safeHref(value);
  return (
    <div className="pe-link-target">
      <label>
        Ziel: {name}
        <input
          type="text"
          value={value}
          placeholder="#anker, /seite oder https://…"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(event) => editMode.onChange(path, event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // The sections have key handlers of their own around their content (slider, accordion).
          onKeyDown={(event) => event.stopPropagation()}
        />
      </label>
      {/* Not shown while typing: "https:" on the way to "https://…" is not a mistake yet. */}
      {invalid && (
        <div id={errorId} role="alert" hidden={focused}>
          <span>Diese Adresse ist nicht erlaubt. Möglich: #anker, /seite, http(s)://, mailto:, tel:</span>
        </div>
      )}
    </div>
  );
}
