import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Contact from './Contact';
import { fieldNames, renderEditing, setTextAndBlur } from '../sections/editingTestUtils';
import type { SectionProps } from '../sections/types';

let mockUploads = true;
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_group: string, _key: string, fallback: string) => fallback,
    getFeatureEnabled: () => mockUploads,
  }),
}));

const content = {
  sectionTitle: 'Melden',
  heading: 'Reden wir',
  subtext: 'Bis bald',
  info: { address: 'Weg 1', phone: '030 1', email: 'a@b.de' },
  socials: [
    { icon: 'fab fa-linkedin-in', href: '#a' },
    { icon: 'fab fa-twitter', href: '#b' },
    { icon: 'fab fa-github', href: '#c' },
  ],
  form: {
    namePlaceholder: 'Ihr Name',
    emailPlaceholder: 'Ihre Mail',
    subjectPlaceholder: 'Worum geht es?',
    messagePlaceholder: 'Ihre Zeilen',
    dropzoneText: 'Hier ablegen',
    dropzoneDragging: 'Loslassen',
    dropzoneHint: 'Höchstens {{maxFiles}}',
    uploadLabel: 'Anlagen',
    submitLabel: 'Abschicken',
    sendingLabel: 'Moment …',
    successMsg: 'Danke!',
  },
};

type Variant = SectionProps<'contact'>['variant'];
const VARIANTS: Variant[] = ['default', 'minimal', 'full-width'];

// accessible name, path, stored text
type Field = [string, string, string];
const TITLE: Field = ['Abschnittstitel', 'sectionTitle', content.sectionTitle];
const INFO: Field[] = [
  ['Überschrift', 'heading', content.heading],
  ['Untertext', 'subtext', content.subtext],
  ['Adresse', 'info.address', content.info.address],
  ['Telefon', 'info.phone', content.info.phone],
  ['E-Mail-Adresse', 'info.email', content.info.email],
];
const INPUTS: Field[] = [
  ['Feld Name', 'form.namePlaceholder', content.form.namePlaceholder],
  ['Feld E-Mail', 'form.emailPlaceholder', content.form.emailPlaceholder],
  ['Feld Betreff', 'form.subjectPlaceholder', content.form.subjectPlaceholder],
  ['Feld Nachricht', 'form.messagePlaceholder', content.form.messagePlaceholder],
];
const UPLOAD: Field[] = [
  ['Upload-Beschriftung', 'form.uploadLabel', content.form.uploadLabel],
  ['Ablagetext', 'form.dropzoneText', content.form.dropzoneText],
];
const SUBMIT: Field = ['Senden-Button', 'form.submitLabel', content.form.submitLabel];
// Not on screen at rest: the block below the form offers them.
const SEND_STATES: Field[] = [
  ['Erfolgsmeldung', 'form.successMsg', content.form.successMsg],
  ['Button beim Senden', 'form.sendingLabel', content.form.sendingLabel],
];
const DROP_STATES: Field[] = [
  ['Ablagetext beim Ziehen', 'form.dropzoneDragging', content.form.dropzoneDragging],
  ['Upload-Hinweis', 'form.dropzoneHint', content.form.dropzoneHint],
];

const AT_REST: Record<Variant, Field[]> = {
  default: [TITLE, ...INFO, ...INPUTS, ...UPLOAD, SUBMIT],
  minimal: [TITLE, ...INFO],
  'full-width': [TITLE, ...INPUTS, SUBMIT],
};
const IN_BLOCK: Record<Variant, Field[]> = {
  default: [...SEND_STATES, ...DROP_STATES],
  minimal: [],
  'full-width': SEND_STATES,
};
const fieldsOf = (variant: Variant) => [...AT_REST[variant], ...IN_BLOCK[variant]];

const onChange = jest.fn();

beforeEach(() => {
  onChange.mockClear();
  mockUploads = true;
});

describe.each(VARIANTS)('contact/%s inline editing', (variant) => {
  it('adds nothing with editing off, and shows the stored texts', () => {
    const { container } = render(<Contact variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-form-texts')).toBeNull();
    for (const [, , stored] of AT_REST[variant]) expect(container.textContent).toContain(stored);
  });

  it.each(fieldsOf(variant))('reports a blur on "%s" as %s', (name, path, stored) => {
    renderEditing(<Contact variant={variant} content={content} />, onChange);
    const field = screen.getByRole('textbox', { name });
    expect(field.textContent).toBe(stored);
    setTextAndBlur(field, 'Neu');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers every field it can show for empty content', () => {
    renderEditing(<Contact variant={variant} content={{}} />, onChange);
    expect(fieldNames()).toEqual(fieldsOf(variant).map(([name]) => name));
  });

  it('lists the texts that are not on screen at rest after the form, not inside it', () => {
    const { container } = renderEditing(<Contact variant={variant} content={content} />, onChange);
    expect(container.querySelectorAll('.pe-form-texts')).toHaveLength(IN_BLOCK[variant].length ? 1 : 0);
    // Nor as a cell of its own in the two-column grid.
    expect(container.querySelector('form .pe-form-texts, .contact-content > .pe-form-texts')).toBeNull();
  });
});

it('offers no dropzone texts while uploads are off', () => {
  mockUploads = false;
  renderEditing(<Contact variant="default" content={content} />, onChange);
  expect(fieldNames()).toEqual([TITLE, ...INFO, ...INPUTS, SUBMIT, ...SEND_STATES].map(([name]) => name));
});

describe.each<Variant>(['default', 'minimal'])('contact/%s social links while editing', (variant) => {
  it('removes and moves them with controls beside the link, and adds none', () => {
    const { container } = renderEditing(<Contact variant={variant} content={content} />, onChange);
    const [first, second, third] = content.socials;
    expect(container.querySelector('a button, a .pe-item-controls')).toBeNull();
    // The second link: a wrong index would remove or move another one.
    const controls = container.querySelectorAll<HTMLElement>('.pe-item-controls')[1];
    expect(controls.previousElementSibling).toHaveAttribute('href', '#b');
    fireEvent.click(within(controls).getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('socials', [first, third]);
    fireEvent.click(within(controls).getByRole('button', { name: 'Nach unten verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('socials', [first, third, second]);
    // A new link could never get its icon: there is no editor for it.
    expect(screen.queryByRole('button', { name: 'Hinzufügen' })).toBeNull();
  });
});

describe.each<Variant>(['default', 'minimal'])('contact/%s social link targets while editing', (variant) => {
  it('has a field per link, after the row of icons, that writes its target', () => {
    const { container } = renderEditing(<Contact variant={variant} content={content} />, onChange);
    const targets = ['LinkedIn', 'Twitter', 'GitHub'].map((name) => screen.getByRole('textbox', { name: `Ziel: ${name}` }));
    targets.forEach((target, i) => expect(target).toHaveValue(content.socials[i].href));
    expect(container.querySelector('.social-links .pe-link-target')).toBeNull();
    fireEvent.change(targets[1], { target: { value: 'https://example.com/a' } });
    expect(onChange).toHaveBeenCalledWith('socials.1.href', 'https://example.com/a');
  });

  it('says that an icon without a target is no link', () => {
    renderEditing(<Contact variant={variant} content={{ socials: [{ icon: 'fab fa-github', href: '' }] }} />, onChange);
    expect(screen.getByRole('textbox', { name: 'Ziel: GitHub' })).toHaveAccessibleDescription('Ohne Ziel ist das Symbol kein Link.');
    expect(screen.queryByRole('link', { name: 'GitHub' })).toBeNull();
  });

  it('names the field of an icon without a name of its own by its position', () => {
    renderEditing(<Contact variant={variant} content={{ socials: [{ href: '#a' }, { href: '#b' }] }} />, onChange);
    expect(screen.getByRole('textbox', { name: 'Ziel: Eintrag 2' })).toHaveValue('#b');
  });
});

it('contact/full-width draws no social links, and no target fields', () => {
  renderEditing(<Contact variant="full-width" content={content} />, onChange);
  expect(screen.queryByRole('textbox', { name: /^Ziel:/ })).toBeNull();
});

describe('contact upload while editing', () => {
  const ROUTES: [string, (section: HTMLElement) => void][] = [
    ['a click on the dropzone', (section) => fireEvent.click(section.querySelector('.dropzone')!)],
    ['Enter on the dropzone', (section) => fireEvent.keyDown(section.querySelector('.dropzone')!, { key: 'Enter' })],
    ['Space on the dropzone', (section) => fireEvent.keyDown(section.querySelector('.dropzone')!, { key: ' ' })],
    ['a click on the upload label', (section) => fireEvent.click(section.querySelector('#contact-upload-label')!)],
  ];
  const input = (section: HTMLElement) => section.querySelector<HTMLInputElement>('#contact-upload')!;
  // The picker opens with a click on the file input. A listener, not a spy on `click()`: a label does not call that.
  const opens = (section: HTMLElement, use: (section: HTMLElement) => void) => {
    const clicked = jest.fn();
    input(section).addEventListener('click', clicked);
    use(section);
    return clicked.mock.calls.length > 0;
  };

  it.each(ROUTES)('does not open on %s while editing', (_route, use) => {
    // Editing off first: the route does open it, so the second expectation can fail.
    const site = render(<Contact variant="default" content={content} />);
    expect(opens(site.container, use)).toBe(true);
    site.unmount();

    const editor = renderEditing(<Contact variant="default" content={content} />, onChange);
    expect(opens(editor.container, use)).toBe(false);
  });

  it('does not open on a click into the dropzone text to edit it', () => {
    const { container } = renderEditing(<Contact variant="default" content={content} />, onChange);
    const clicked = jest.spyOn(input(container), 'click');
    fireEvent.click(screen.getByRole('textbox', { name: 'Ablagetext' }));
    expect(clicked).not.toHaveBeenCalled();
  });

  // `fireEvent` returns false when the event was cancelled: left alone, the browser would open the dropped file.
  const drop = (section: HTMLElement) =>
    fireEvent.drop(section.querySelector('.dropzone')!, { dataTransfer: { files: [new File(['x'], 'plan.pdf')] } });

  it('takes no dropped file, and still cancels the drop', () => {
    // Editing off first: the drop does add the file, so the last expectation can fail.
    const site = render(<Contact variant="default" content={content} />);
    expect(drop(site.container)).toBe(false);
    expect(site.container.querySelector('.file-item')).not.toBeNull();
    site.unmount();

    const editor = renderEditing(<Contact variant="default" content={content} />, onChange);
    expect(drop(editor.container)).toBe(false);
    expect(editor.container.querySelector('.file-item')).toBeNull();
  });

  it('keeps its text and offers no drop while something is dragged over it', () => {
    const drag = () => ({ dataTransfer: { files: [], dropEffect: 'copy' } });
    // Editing off first: a drag does swap the text, which would overwrite what is being typed in the field.
    const site = render(<Contact variant="default" content={content} />);
    fireEvent.dragEnter(site.container.querySelector('.dropzone')!, drag());
    expect(site.container.querySelector('.dropzone')).toHaveClass('dragging');
    expect(site.container.querySelector('.dropzone-text')!.textContent).toBe(content.form.dropzoneDragging);
    site.unmount();

    const editor = renderEditing(<Contact variant="default" content={content} />, onChange);
    const zone = editor.container.querySelector('.dropzone')!;
    const field = screen.getByRole('textbox', { name: 'Ablagetext' });
    const [enter, over, leave] = [drag(), drag(), drag()];
    fireEvent.dragEnter(zone, enter);
    expect(field.textContent).toBe(content.form.dropzoneText);
    expect(zone).not.toHaveClass('dragging');
    fireEvent.dragOver(zone, over);
    fireEvent.dragLeave(zone, leave);
    // "none" shows the not-allowed cursor.
    expect([enter, over, leave].map((event) => event.dataTransfer.dropEffect)).toEqual(['none', 'none', 'none']);
  });

  it('has no button around the dropzone text, and nothing that marks it disabled', () => {
    const attributes = (section: HTMLElement) =>
      ['role', 'tabindex', 'aria-disabled'].map((name) => section.querySelector('.dropzone')!.getAttribute(name));
    const site = render(<Contact variant="default" content={content} />);
    expect(attributes(site.container)).toEqual(['button', '0', 'false']);
    site.unmount();

    const editor = renderEditing(<Contact variant="default" content={content} />, onChange);
    expect(attributes(editor.container)).toEqual([null, null, 'false']);
    const field = screen.getByRole('textbox', { name: 'Ablagetext' });
    expect(field.closest('button, [role="button"], [aria-disabled="true"]')).toBeNull();
  });
});
