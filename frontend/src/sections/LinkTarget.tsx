import React, { useContext, useId, useState } from 'react';
import { safeHref } from '../utils/safeUrl';
import { EditModeContext } from './EditModeContext';

interface LinkTargetProps {
  path: string;
  value?: string;
  /** What the link is to the user, in German: the field is named "Ziel: <name>". */
  name: string;
  /** What the site does with this link while its target is empty, in German: that differs from section to section. */
  whenEmpty: string;
}

/**
 * The target of a link of a section, in a field of its own below the link. Outside the editor it adds no element: the site's markup stays
 * as it was. Every change is reported at once, also a target the site would not follow: the field says so, and the save refuses it.
 */
export function LinkTarget({ path, value = '', name, whenEmpty }: LinkTargetProps) {
  const editMode = useContext(EditModeContext);
  const noteId = useId();
  const [focused, setFocused] = useState(false);
  if (!editMode) return null;

  const empty = /^ *$/.test(value); // the site and the save strip spaces before they look at a target
  const invalid = !empty && !safeHref(value);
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
          aria-describedby={empty || invalid ? noteId : undefined}
          onChange={(event) => editMode.onChange(path, event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // The sections have key handlers of their own around their content (slider, accordion).
          onKeyDown={(event) => event.stopPropagation()}
        />
      </label>
      {empty && (
        <div id={noteId}>
          <span>{whenEmpty}</span>
        </div>
      )}
      {/* Not shown while typing: "https:" on the way to "https://…" is not a mistake yet. */}
      {invalid && (
        <div id={noteId} role="alert" hidden={focused}>
          <span>Diese Adresse ist nicht erlaubt. Möglich: #anker, /seite, http(s)://, mailto:, tel:</span>
        </div>
      )}
    </div>
  );
}
