/**
 * A section is added to the editable preview from the library (#47): before the first or after any drawn section. The focus and the view
 * go to the new section.
 */
import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PageRenderer } from './PageRenderer';

jest.mock('./SectionRenderer', () => {
  const React = require('react');
  return { SectionRenderer: (props: any) => React.createElement('section', { id: props.anchor }, props.content.title) };
});

const section = (id: string, type: string, visible = true) => ({ id, type, variant: 'default', visible, anchor: id, content: { title: id } }) as any;
// Drawn: s1 and s3, at the places 1 and 2.
const SECTIONS = [section('s1', 'hero'), section('s2', 'about', false), section('s3', 'services')];

/** The editor's part: it holds the sections and puts a new one where the preview says. */
function Editor({ sections, onAddSection = () => {} }: { sections: any[]; onAddSection?: (...args: unknown[]) => void }) {
  const [list, setList] = useState(sections);
  return (
    <PageRenderer
      mode="preview"
      editable
      page={{ slug: 'home', title: 'Start', type: 'STANDARD', sections: list }}
      onSectionsChange={() => {}}
      onReorder={() => {}}
      onAddSection={(after, type, variant) => {
        onAddSection(after, type, variant);
        setList((old) => {
          const at = after === null ? 0 : old.findIndex((s) => s.id === after) + 1;
          return [...old.slice(0, at), { ...section('neu', type), variant }, ...old.slice(at)];
        });
      }}
    />
  );
}

const originalScrollIntoView = Element.prototype.scrollIntoView;
beforeEach(() => {
  Element.prototype.scrollIntoView = jest.fn(); // jsdom has none
});
afterEach(() => {
  Element.prototype.scrollIntoView = originalScrollIntoView;
});

const addButton = (place: string) => screen.getByRole('button', { name: `Section hinzufügen ${place}` });
const addButtons = () => screen.queryAllByRole('button', { name: /^Section hinzufügen/ });
const library = () => screen.queryByRole('dialog', { name: 'Section hinzufügen' }) as HTMLDialogElement | null;
const choose = (tile: string) => fireEvent.click(within(library()!).getByRole('button', { name: tile }));
const handle = (place: number) => screen.getByRole('button', { name: `Section ${place} verschieben` });
const drawn = (container: HTMLElement) => Array.from(container.querySelectorAll('.pe-section section'), (element) => element.id);

describe('PageRenderer, adding a section', () => {
  it('has a row to add one before the first and after each drawn section', () => {
    const { container } = render(<Editor sections={SECTIONS} />);

    expect(addButtons().map((button) => button.getAttribute('aria-label'))).toEqual([
      'Section hinzufügen am Anfang',
      'Section hinzufügen nach Section 1',
      'Section hinzufügen nach Section 2',
    ]);
    for (const button of addButtons()) {
      expect(button).toHaveTextContent('Section hinzufügen');
      expect(button).toHaveAttribute('type', 'button');
    }
    // The first above the list, each other one at the end of the wrapper of its section, which it moves with.
    const wrappers = container.querySelectorAll('.pe-section');
    expect(wrappers).toHaveLength(2);
    wrappers.forEach((wrapper, index) => expect(wrapper.lastElementChild).toContainElement(addButton(`nach Section ${index + 1}`)));
    expect(addButton('am Anfang').closest('.pe-section')).toBeNull();
    expect(addButton('am Anfang').compareDocumentPosition(wrappers[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('has no such row without onAddSection, on the site or without the sort controls', () => {
    const page = { slug: 'home', title: 'Start', type: 'STANDARD' as const, sections: SECTIONS };
    const noop = () => {};

    for (const element of [
      <PageRenderer mode="preview" editable page={page} onSectionsChange={noop} onReorder={noop} />,
      <PageRenderer mode="preview" editable page={page} onSectionsChange={noop} onAddSection={noop} />,
      <PageRenderer mode="preview" page={page} onReorder={noop} onAddSection={noop} />,
      <PageRenderer mode="live" page={page} onAddSection={noop} />,
    ]) {
      const { unmount } = render(element);
      expect(addButtons()).toEqual([]);
      unmount();
    }
  });

  it.each([
    ['no section', []],
    ['only a hidden section', [section('s1', 'about', false)]],
  ])('with %s has one place to add one, which opens the library', (_, sections) => {
    render(<Editor sections={sections} />);
    expect(addButtons()).toHaveLength(1);

    fireEvent.click(addButton('am Anfang'));
    choose('Text – default');

    expect(handle(1)).toHaveFocus();
  });

  it.each([
    ['the Schließen button', () => fireEvent.click(screen.getByRole('button', { name: 'Schließen' }))],
    // What Escape ends in: the browser closes a modal dialog, which says so.
    ['Escape', () => act(() => library()!.close())],
  ])('gives the focus back to the button that opened the library when it is closed by %s', (_, close) => {
    const onAddSection = jest.fn();
    const { container } = render(<Editor sections={SECTIONS} onAddSection={onAddSection} />);
    const opener = addButton('nach Section 1');

    fireEvent.click(opener);
    // After the sections: a tile repeats element ids of real ones (the contact form's).
    const last = container.querySelectorAll('.pe-section')[1];
    expect(last.compareDocumentPosition(library()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    close();

    expect(library()).toBeNull();
    expect(opener).toHaveFocus();
    expect(onAddSection).not.toHaveBeenCalled();
  });

  it.each([
    ['am Anfang', null, 1, ['neu', 's1', 's3']],
    ['nach Section 1', 's1', 2, ['s1', 'neu', 's3']],
    ['nach Section 2', 's3', 3, ['s1', 's3', 'neu']],
  ])('adds the chosen section %s, closes the library, goes to it and reads out its place', async (name, after, place, order) => {
    const onAddSection = jest.fn();
    const { container } = render(<Editor sections={SECTIONS} onAddSection={onAddSection} />);
    fireEvent.click(addButton(name as string));

    choose('Galerie – masonry');

    expect(onAddSection.mock.calls).toEqual([[after, 'gallery', 'masonry']]);
    expect(library()).toBeNull();
    expect(drawn(container)).toEqual(order);
    expect(handle(place as number)).toHaveFocus();
    const added = container.querySelector('#neu')!.closest('.pe-section');
    expect((Element.prototype.scrollIntoView as jest.Mock).mock.instances).toEqual([added, handle(place as number).parentElement]);
    // Not in the step that takes the dialog away: until then the live region was inert, and what changes with that is not read.
    const announcer = container.querySelector('.pe-announcer')!;
    expect(announcer.textContent).toBe('');
    await waitFor(() => expect(announcer.textContent).toBe(`Section an Position ${place} von 3 eingefügt.`));
  });

  // A held Enter repeats, and on a button every repeat is a click: the library would open and close for as long as the key is down.
  it('ignores a repeated Enter on the buttons that open the library', () => {
    render(<Editor sections={SECTIONS} />);

    for (const button of addButtons()) {
      // false: the key's default action, the click, is cancelled.
      expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
      expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    }
  });

  it('takes the contact tiles away when the page has a contact section, a hidden one too', () => {
    render(<Editor sections={[section('s1', 'contact', false)]} />);

    fireEvent.click(addButton('am Anfang'));

    expect(within(library()!).queryByRole('button', { name: /^Kontakt/ })).toBeNull();
    expect(library()).toHaveTextContent('Kontakt: Die Seite hat schon ein Kontaktformular.');
  });
});
