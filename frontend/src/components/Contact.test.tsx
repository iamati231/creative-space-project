import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Contact from './Contact';

jest.mock('../services/api', () => ({
  submitContact: jest.fn(),
}));

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({
    contact: {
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
    },
  }),
}));

jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_group: string, _key: string, fallback: string) => fallback,
  }),
}));

test('every input/textarea label is associated via htmlFor/id', () => {
  render(<Contact />);
  // getByLabelText throws if the label isn't correctly wired to its control.
  expect(screen.getByLabelText('Name')).toBeInTheDocument();
  expect(screen.getByLabelText('E-Mail')).toBeInTheDocument();
  expect(screen.getByLabelText('Betreff')).toBeInTheDocument();
  expect(screen.getByLabelText('Nachricht')).toBeInTheDocument();
});

test('a validation error is wired to its field via aria-describedby', () => {
  render(<Contact />);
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
  render(<Contact />);
  const subjectInput = screen.getByLabelText('Betreff');
  expect(subjectInput).toHaveAttribute('id', 'contact-subject');
  expect(subjectInput).toHaveAttribute('aria-invalid', 'false');
});

test('the upload dropzone is keyboard-operable (the real file input is display:none, so Tab/Enter must land on the dropzone itself)', () => {
  const clickSpy = jest.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  render(<Contact />);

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
  render(<Contact />);
  const linkedin = screen.getByRole('link', { name: 'LinkedIn' });
  expect(linkedin.querySelector('i')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByRole('link', { name: 'Unser Blog' })).toBeInTheDocument();
});

test('the enabled dropzone is not aria-disabled and is described by its instruction and constraints', () => {
  render(<Contact />);
  const dropzone = screen.getByRole('button', { name: 'Dateien' });
  expect(dropzone).toHaveAttribute('aria-disabled', 'false');
  expect(describedBy(dropzone)).toMatch(/max\. 10MB/);
});

test('at the file limit the dropzone is exposed as disabled: aria-disabled, out of the tab order, reason announced, inert', () => {
  const clickSpy = jest.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  render(<Contact />);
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
