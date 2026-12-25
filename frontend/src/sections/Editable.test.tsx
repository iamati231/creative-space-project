import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Editable } from './Editable';
import { EditModeContext } from './EditModeContext';

const onChange = jest.fn();
const renderEditing = (ui: React.ReactElement) =>
  render(<EditModeContext.Provider value={{ onChange }}>{ui}</EditModeContext.Provider>);

beforeEach(() => onChange.mockClear());
// jsdom has no execCommand of its own: a test puts one on the document.
afterEach(() => delete (document as any).execCommand);

describe('Editable', () => {
  it('renders children verbatim with no context', () => {
    const { container } = render(<Editable path="title">Hallo</Editable>);
    expect(container.innerHTML).toBe('Hallo');
    expect(container.querySelector('[contenteditable]')).toBeNull();
  });

  it('calls onChange on blur with the edited text', () => {
    renderEditing(<Editable path="title">Hallo</Editable>);
    const field = screen.getByRole('textbox', { name: 'Text' });
    field.textContent = 'Servus';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('title', 'Servus');
  });

  it('does not call onChange when the text is unchanged, with or without children', () => {
    renderEditing(
      <>
        <Editable path="title">Hallo</Editable>
        <Editable path="subtitle" />
        <Editable path="text" multiline />
      </>,
    );
    const fields = screen.getAllByRole('textbox');
    fields.forEach((field) => fireEvent.blur(field));
    expect(onChange).not.toHaveBeenCalled();
    // Nor is a field replaced: the very same elements are still there.
    screen.getAllByRole('textbox').forEach((field, i) => expect(field).toBe(fields[i]));
  });

  // What a section shows for an empty value (a fallback) stays the same when that value is emptied again: React sees nothing new.
  it('shows the stored text again after an edit the state does not take', () => {
    renderEditing(<Editable path="title">Hallo</Editable>);
    const field = screen.getByRole('textbox');
    field.textContent = '';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledWith('title', '');
    expect(screen.getByRole('textbox').textContent).toBe('Hallo');
    // Still the same element: a replaced one loses the focus on a window switch and sends Tab back into the field after Enter.
    expect(screen.getByRole('textbox')).toBe(field);
  });

  it('drops a trailing line break from the field that it does not store', () => {
    renderEditing(<Editable path="text" multiline>a</Editable>);
    const field = screen.getByRole('textbox');
    field.textContent = 'a\n';
    fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox').textContent).toBe('a');
  });

  it('shows a later change from outside after an edit that replaced the text node', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <EditModeContext.Provider value={{ onChange }}>{children}</EditModeContext.Provider>
    );
    const { rerender } = render(<Editable path="title">Alt</Editable>, { wrapper });
    const field = screen.getByRole('textbox');
    field.textContent = 'Neu';
    fireEvent.blur(field);
    rerender(<Editable path="title">Von außen</Editable>);
    expect(screen.getByRole('textbox').textContent).toBe('Von außen');
  });

  it('swallows a click, so a link around the field is not followed', () => {
    const outer = jest.fn();
    renderEditing(
      <a href="#x" onClick={outer}>
        <Editable path="title">Hallo</Editable>
      </a>,
    );
    expect(fireEvent.click(screen.getByRole('textbox'))).toBe(false);
    expect(outer).not.toHaveBeenCalled();
  });

  it('keeps keys from the key handlers around the field', () => {
    const outer = jest.fn();
    renderEditing(
      <div onKeyDown={outer}>
        <Editable path="title">Hallo</Editable>
      </div>,
    );
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: ' ' });
    expect(outer).not.toHaveBeenCalled();
  });

  it('commits a single-line field on Enter, and leaves Enter in a multiline field to the browser', () => {
    renderEditing(
      <>
        <Editable path="title">Hallo</Editable>
        <Editable path="text" multiline>Zeile</Editable>
      </>,
    );
    const [single, multi] = screen.getAllByRole('textbox');
    expect(single).toHaveAttribute('aria-multiline', 'false');
    expect(multi).toHaveAttribute('aria-multiline', 'true');
    const blurSingle = jest.spyOn(single, 'blur');
    const blurMulti = jest.spyOn(multi, 'blur');

    expect(fireEvent.keyDown(single, { key: 'Enter' })).toBe(false);
    expect(blurSingle).toHaveBeenCalled();
    expect(fireEvent.keyDown(multi, { key: 'Enter' })).toBe(true);
    expect(blurMulti).not.toHaveBeenCalled();
  });

  // Japanese, Chinese and Korean input methods: the Enter takes the suggested characters into the field.
  it('leaves an Enter that ends an input method composition to the browser', () => {
    renderEditing(<Editable path="title">Hallo</Editable>);
    const field = screen.getByRole('textbox');
    const blur = jest.spyOn(field, 'blur');

    expect(fireEvent.keyDown(field, { key: 'Enter', isComposing: true })).toBe(true);
    expect(blur).not.toHaveBeenCalled();
  });

  it('gives every field pre-wrap, and only a multiline one the text as it is stored (no text-transform)', () => {
    renderEditing(
      <>
        <Editable path="title">Hallo</Editable>
        <Editable path="text" multiline>Zeile</Editable>
      </>,
    );
    const [single, multi] = screen.getAllByRole('textbox');
    expect(single).toHaveStyle({ whiteSpace: 'pre-wrap' });
    expect(single.style.textTransform).toBe('');
    expect(multi).toHaveStyle({ whiteSpace: 'pre-wrap', textTransform: 'none' });
  });

  it('leaves an untouched multiline value that ends in a line break alone', () => {
    renderEditing(<Editable path="text" multiline>{'a\n'}</Editable>);
    const field = screen.getByRole('textbox');
    Object.defineProperty(field, 'innerText', { value: 'a\n' });
    fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps the line breaks of a multiline field', () => {
    renderEditing(<Editable path="text" multiline>alt</Editable>);
    const field = screen.getByRole('textbox');
    Object.defineProperty(field, 'innerText', { value: 'a\nb\n' });
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledWith('text', 'a\nb');
  });

  it.each([
    [false, 'a\nb', 'a b'],
    [true, 'a\nb', 'a\nb'],
    // A Windows clipboard ends a line with CR LF.
    [false, 'a\r\n\r\nb', 'a b'],
    [true, 'a\r\nb', 'a\nb'],
  ])('pastes plain text (multiline: %s, clipboard: %j)', (multiline, clipboard, inserted) => {
    const execCommand = jest.fn();
    document.execCommand = execCommand;
    const getData = jest.fn(() => clipboard);
    renderEditing(<Editable path="title" multiline={multiline} />);

    expect(fireEvent.paste(screen.getByRole('textbox'), { clipboardData: { getData } })).toBe(false);
    expect(getData).toHaveBeenCalledWith('text/plain');
    expect(execCommand).toHaveBeenCalledWith('insertText', false, inserted);
  });

  it('keeps an empty field reachable, named after its placeholder', () => {
    renderEditing(<Editable path="title" placeholder="Titel" />);
    const field = screen.getByRole('textbox', { name: 'Titel' });
    expect(field).toHaveAttribute('aria-label', 'Titel');
    expect(field).toHaveAttribute('data-placeholder', 'Titel');
  });
});
