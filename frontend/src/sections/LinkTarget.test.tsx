import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { LinkTarget } from './LinkTarget';
import { renderEditing } from './editingTestUtils';
import { EditModeContext } from './EditModeContext';

const field = () => screen.getByRole('textbox', { name: 'Ziel: Button' });
const NOTE = 'Ohne Ziel passiert nichts.';

/** The field as the editor feeds it: what it reports comes back as its value. */
function Fed({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <EditModeContext.Provider value={{ onChange: (_, next) => setValue(next as string) }}>
      <LinkTarget path="button.href" value={value} name="Button" whenEmpty={NOTE} />
    </EditModeContext.Provider>
  );
}

it('adds nothing outside the editor', () => {
  const { container } = render(<LinkTarget path="button.href" value="#contact" name="Button" whenEmpty={NOTE} />);
  expect(container).toBeEmptyDOMElement();
});

it('shows the stored target and reports every change with its path', () => {
  const onChange = jest.fn();
  renderEditing(<LinkTarget path="button.href" value="#contact" name="Button" whenEmpty={NOTE} />, onChange);
  expect(field()).toHaveValue('#contact');
  fireEvent.change(field(), { target: { value: '/leistungen' } });
  expect(onChange).toHaveBeenCalledWith('button.href', '/leistungen');
});

it.each(['', '#contact', '/seite', 'https://example.com/a', 'mailto:info@example.com', 'tel:+49123'])(
  'takes "%s" without a complaint',
  (value) => {
    renderEditing(<LinkTarget path="button.href" value={value} name="Button" whenEmpty={NOTE} />, jest.fn());
    expect(field()).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).toBeNull();
  },
);

it('says that a target the site would not follow is not allowed, but not while it is being typed', () => {
  render(<Fed />);
  fireEvent.focus(field());
  fireEvent.change(field(), { target: { value: 'javascript:alert(1)' } });
  expect(field()).toHaveValue('javascript:alert(1)'); // kept as typed: the save refuses it, nothing is replaced behind the back
  expect(field()).toHaveAttribute('aria-invalid', 'true');
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.blur(field());
  expect(screen.getByRole('alert')).toHaveTextContent('nicht erlaubt');
  expect(field()).toHaveAccessibleDescription(/nicht erlaubt/);
});

it('says so at once for a stored target that is not allowed', () => {
  renderEditing(<LinkTarget path="button.href" value="data:text/html,x" name="Button" whenEmpty={NOTE} />, jest.fn());
  expect(screen.getByRole('alert')).toHaveTextContent('nicht erlaubt');
});

it.each(['', '  '])('says what the site does with an empty target ("%s"), which is not a mistake', (value) => {
  renderEditing(<LinkTarget path="button.href" value={value} name="Button" whenEmpty={NOTE} />, jest.fn());
  expect(field()).toHaveAccessibleDescription(NOTE);
  expect(field()).not.toHaveAttribute('aria-invalid');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('says nothing about an empty target where there is one', () => {
  renderEditing(<LinkTarget path="button.href" value="#contact" name="Button" whenEmpty={NOTE} />, jest.fn());
  expect(screen.queryByText(NOTE)).toBeNull();
});

// The sections have key handlers of their own around their content (slider, accordion).
it('keeps its keys to itself', () => {
  const onKeyDown = jest.fn();
  renderEditing(
    <div onKeyDown={onKeyDown}>
      <LinkTarget path="button.href" value="" name="Button" whenEmpty={NOTE} />
    </div>,
    jest.fn(),
  );
  fireEvent.keyDown(field(), { key: 'ArrowRight' });
  expect(onKeyDown).not.toHaveBeenCalled();
});
