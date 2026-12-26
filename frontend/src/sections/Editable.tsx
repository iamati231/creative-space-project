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

  const stored = children ?? '';
  // What the field holds, as it would be reported. innerText has the line breaks the browser inserts, plus one of its own at the end.
  const typed = (field: HTMLElement) => {
    const raw = (multiline ? field.innerText ?? field.textContent : field.textContent) ?? '';
    return { raw, text: multiline ? raw.replace(/\n$/, '') : raw };
  };

  return (
    <span
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={!!multiline}
      aria-label={placeholder}
      data-editable
      data-placeholder={placeholder}
      // Inline, so that no CSS around the field changes what is stored: without pre-wrap the browser types a non-breaking space where
      // a plain one would not show, and innerText (multiline) reads the text as rendered, capitals included.
      style={{ whiteSpace: 'pre-wrap', textTransform: multiline ? 'none' : undefined }}
      // Labels sit inside links, buttons and <label>s: a click edits the text and must not follow, press or check them.
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      // The sections have key handlers of their own around their texts (accordion, slider).
      onKeyDown={(event) => {
        event.stopPropagation();
        // An Enter that ends an input method's composition takes the suggested characters into the field: it is the browser's.
        if (event.key === 'Enter' && !multiline && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      // The change is reported on blur. Until then the field says that it holds one, for whoever asks before the page is left.
      onInput={(event) => {
        event.currentTarget.toggleAttribute('data-uncommitted', typed(event.currentTarget).text !== stored);
      }}
      onBlur={(event) => {
        const field = event.currentTarget;
        field.removeAttribute('data-uncommitted');
        const { raw, text } = typed(field);
        if (raw === stored) return; // untouched: a blur never rewrites
        // Back to the stored text before the change is reported: React draws a new value over it, and has nothing to draw when the
        // value stays (a shown fallback that was deleted). The element stays, so focus and the tab order do too.
        field.textContent = stored;
        if (text !== stored) editMode.onChange(path, text);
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
