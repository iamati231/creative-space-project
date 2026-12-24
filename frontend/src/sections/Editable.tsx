import React, { useContext } from 'react';
import { EditModeContext } from './EditModeContext';

interface EditableProps {
  path: string;
  children?: string;
  multiline?: boolean;
  /** A short German field name: the accessible name of the field, and what an empty one shows. */
  placeholder?: string;
}

/** A text of a section that the editor changes in place. Outside the editor it adds no element: the site's markup stays as it was. */
export function Editable({ path, children, multiline, placeholder = 'Text' }: EditableProps) {
  const editMode = useContext(EditModeContext);
  if (!editMode) return <>{children}</>;

  return (
    <span
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={!!multiline}
      aria-label={placeholder}
      data-editable
      data-placeholder={placeholder}
      // innerText is the text as rendered: set inline, so that no CSS around a multiline field changes what a blur stores.
      style={multiline ? { whiteSpace: 'pre-wrap', textTransform: 'none' } : undefined}
      // Labels sit inside links, buttons and <label>s: a click edits the text and must not follow, press or check them.
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      // The sections have key handlers of their own around their texts (accordion, slider).
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter' && !multiline) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      onBlur={(event) => {
        const { innerText, textContent } = event.currentTarget;
        // innerText has the line breaks the browser inserts, plus one of its own at the end.
        const text = multiline ? (innerText ?? textContent).replace(/\n$/, '') : textContent;
        if (text !== (children ?? '')) editMode.onChange(path, text);
      }}
      onPaste={(event) => {
        event.preventDefault();
        const plain = event.clipboardData.getData('text/plain');
        document.execCommand('insertText', false, multiline ? plain.replace(/\r\n?/g, '\n') : plain.replace(/[\r\n]+/g, ' '));
      }}
    >
      {children}
    </span>
  );
}
