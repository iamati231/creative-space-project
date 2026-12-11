import React from 'react';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import Contact from './Contact';

jest.mock('../services/api', () => ({
  submitContact: jest.fn(),
}));

const CONTACT = {
  sectionTitle: 'Kontakt',
  heading: 'Lass uns reden',
  subtext: '',
  info: {},
  socials: [
    { icon: 'fab fa-linkedin-in', href: '#' },
    { icon: 'fab fa-twitter', href: '#', label: 'Unser Blog' },
  ],
  form: {
    namePlaceholder: 'Name',
    emailPlaceholder: 'E-Mail',
    subjectPlaceholder: 'Betreff',
    messagePlaceholder: 'Nachricht',
    uploadLabel: 'Dateien',
    submitLabel: 'Senden',
    sendingLabel: 'Senden …',
    successMsg: 'Danke!',
  },
};

let mockUploadFeature = true;
let mockAllowedTypes = '';
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_group: string, key: string, fallback: string) => (key === 'contact.allowed.types' && mockAllowedTypes ? mockAllowedTypes : fallback),
    getFeatureEnabled: (key: string, fallback: boolean) => (key === 'feature.contact.upload.enabled' ? mockUploadFeature : fallback),
  }),
}));

beforeEach(() => {
  mockUploadFeature = true;
  mockAllowedTypes = '';
});

const renderContact = (content: any = CONTACT) => render(<Contact content={content} variant="default" />);

// A page does not have to carry info and form (the schema makes them optional); the legacy provider always filled them in.
test('a contact content without info and form renders instead of throwing', () => {
  expect(() => renderContact({})).not.toThrow();
});

test('the upload feature flag is read here: with feature.contact.upload.enabled off, the upload field is not offered', () => {
  renderContact();
  expect(screen.getByRole('button', { name: 'Dateien' })).toBeInTheDocument();
  cleanup();

  mockUploadFeature = false;
  renderContact();
  expect(screen.queryByRole('button', { name: 'Dateien' })).toBeNull();
  expect(document.getElementById('contact-upload')).toBeNull();
});

test('every input/textarea label is associated via htmlFor/id', () => {
  renderContact();
  // getByLabelText throws if the label isn't correctly wired to its control.
  expect(screen.getByLabelText('Name')).toBeInTheDocument();
  expect(screen.getByLabelText('E-Mail')).toBeInTheDocument();
  expect(screen.getByLabelText('Betreff')).toBeInTheDocument();
  expect(screen.getByLabelText('Nachricht')).toBeInTheDocument();
});

test('a validation error is wired to its field via aria-describedby', () => {
  renderContact();
  fireEvent.click(screen.getByRole('button', { name: /Senden/ }));

  const nameInput = screen.getByLabelText('Name');
  const describedBy = nameInput.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();

  const errorNode = document.getElementById(describedBy as string);
  expect(errorNode).not.toBeNull();
  expect(errorNode?.textContent).toMatch(/Name/i);
  expect(nameInput).toHaveAttribute('aria-invalid', 'true');
});

test('the subject field carries the same aria wiring as the validated fields', () => {
  renderContact();
  const subjectInput = screen.getByLabelText('Betreff');
  expect(subjectInput).toHaveAttribute('id', 'contact-subject');
  expect(subjectInput).toHaveAttribute('aria-invalid', 'false');
});

test('the upload dropzone is keyboard-operable (the real file input is display:none, so Tab/Enter must land on the dropzone itself)', () => {
  const clickSpy = jest.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  renderContact();

  const dropzone = screen.getByRole('button', { name: 'Dateien' });
  expect(dropzone).toHaveAttribute('tabindex', '0');

  fireEvent.keyDown(dropzone, { key: 'Enter' });
  fireEvent.keyDown(dropzone, { key: ' ' });
  expect(clickSpy).toHaveBeenCalledTimes(2);

  clickSpy.mockRestore();
});

const describedBy = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') || '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent)
    .join(' ');

test('the icon-only social links have an accessible name and hide their icon from assistive technology', () => {
  renderContact();
  const linkedin = screen.getByRole('link', { name: 'LinkedIn' });
  expect(linkedin.querySelector('i')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByRole('link', { name: 'Unser Blog' })).toBeInTheDocument();
});

test('the enabled dropzone is not aria-disabled and is described by its instruction and constraints', () => {
  renderContact();
  const dropzone = screen.getByRole('button', { name: 'Dateien' });
  expect(dropzone).toHaveAttribute('aria-disabled', 'false');
  expect(describedBy(dropzone)).toMatch(/max\. 10MB/);
});

test('at the file limit the dropzone is exposed as disabled: aria-disabled, out of the tab order, reason announced, inert', () => {
  const clickSpy = jest.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  renderContact();
  const files = Array.from({ length: 5 }, (_, i) => new File(['x'], `anhang-${i}.pdf`, { type: 'application/pdf' }));
  fireEvent.change(document.getElementById('contact-upload') as HTMLInputElement, { target: { files } });

  const dropzone = screen.getByRole('button', { name: 'Dateien' });
  expect(dropzone).toHaveAttribute('aria-disabled', 'true');
  expect(dropzone).toHaveAttribute('tabindex', '-1');
  expect(describedBy(dropzone)).toMatch(/Maximal 5 Dateien erreicht/);
  expect(document.getElementById('contact-upload')).toBeDisabled();

  fireEvent.keyDown(dropzone, { key: 'Enter' });
  fireEvent.keyDown(dropzone, { key: ' ' });
  fireEvent.click(dropzone);
  expect(clickSpy).not.toHaveBeenCalled();

  clickSpy.mockRestore();
});

test('a file dropped on the enabled dropzone is added; the zone shows its dragging state in between', () => {
  renderContact();
  const dropzone = screen.getByRole('button', { name: 'Dateien' });
  const data = { dataTransfer: { files: [new File(['x'], 'bericht.pdf', { type: 'application/pdf' })] } };

  expect(fireEvent.dragEnter(dropzone, data)).toBe(false);
  expect(dropzone).toHaveClass('dragging');
  expect(fireEvent.drop(dropzone, data)).toBe(false);
  expect(dropzone).not.toHaveClass('dragging');
  expect(screen.getByText('bericht.pdf')).toBeInTheDocument();
});

test('a file dragged onto the disabled dropzone is swallowed: every drag event is cancelled, the cursor says "not allowed", nothing is added', () => {
  renderContact();
  const first = Array.from({ length: 5 }, (_, i) => new File(['x'], `anhang-${i}.pdf`, { type: 'application/pdf' }));
  fireEvent.change(document.getElementById('contact-upload') as HTMLInputElement, { target: { files: first } });
  const dropzone = screen.getByRole('button', { name: 'Dateien' });
  expect(dropzone).toHaveAttribute('aria-disabled', 'true');

  // fireEvent returns false when the event was cancelled. Left uncancelled, the browser's default for a
  // dropped file is to open it in this tab - the visitor would lose everything typed into the form.
  const data = { dataTransfer: { files: [new File(['x'], 'zu-viel.pdf', { type: 'application/pdf' })], dropEffect: 'copy' } };
  expect(fireEvent.dragEnter(dropzone, data)).toBe(false);
  expect(fireEvent.dragOver(dropzone, data)).toBe(false);
  expect(data.dataTransfer.dropEffect).toBe('none');
  expect(dropzone).not.toHaveClass('dragging');
  fireEvent.dragLeave(dropzone, data); // not cancelable by definition; it must simply not throw or change state
  expect(dropzone).not.toHaveClass('dragging');
  // A drop that reaches the zone anyway is cancelled too and rejected with the reason.
  expect(fireEvent.drop(dropzone, data)).toBe(false);

  expect(document.querySelectorAll('.file-item')).toHaveLength(5);
  expect(screen.queryByText('zu-viel.pdf')).toBeNull();
  expect(screen.getByText(/Maximal 5 Dateien erlaubt/)).toBeInTheDocument();
});

// The allowed types are the administrator's to set (contact.allowed.types), so a type can be any word. The map of icons is a plain
// object: looked up by "constructor" or "__proto__" it answered with what every object inherits, and the class of the icon became
// the source of a function or "[object Object]".
test('the icon of a file is the one the map has for its extension; an extension that only every object has is no icon', () => {
  mockAllowedTypes = 'pdf,zip,constructor,__proto__';
  renderContact();
  const names = ['bericht.pdf', 'paket.zip', 'a.constructor', 'b.__proto__', 'constructor'];
  const files = names.map((name) => new File(['x'], name));
  fireEvent.change(document.getElementById('contact-upload') as HTMLInputElement, { target: { files } });

  const iconOf = (name: string) => screen.getByText(name).closest('.file-item')!.querySelector('i.file-icon')!.className;
  expect(iconOf('bericht.pdf')).toBe('fas fa-file-pdf file-icon');
  expect(iconOf('paket.zip')).toBe('fas fa-file-archive file-icon');
  for (const name of ['a.constructor', 'b.__proto__', 'constructor']) {
    expect(iconOf(name)).toBe('fas fa-file file-icon');
  }
});
