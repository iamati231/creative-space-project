/**
 * Sections are moved by a handle, with the pointer or the keyboard (#47). Only the editable preview has handles: the site and a
 * plain preview keep their markup.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PageRenderer } from './PageRenderer';
import { pressKey, pressToDrag, stackSectionRects } from './editingTestUtils';
import type { PageModel } from './types';

jest.mock('./SectionRenderer', () => {
  const React = require('react');
  const { Editable } = require('./Editable');
  const h = React.createElement;
  return {
    // A field, and a plain input: the input lets its keys through, as the inputs of the contact form do.
    SectionRenderer: (props: any) =>
      h('section', null, h(Editable, { path: 'title' }, props.content.title), h('input', { 'aria-label': `Eingabe ${props.content.title}` })),
  };
});

const section = (id: string, type: string, title: string, visible = true) =>
  ({ id, type, variant: 'default', visible, anchor: id, content: { title } }) as any;
const PAGE: PageModel = {
  slug: 'home',
  title: 'Start',
  type: 'STANDARD',
  sections: [section('s1', 'hero', 'Held'), section('s2', 'about', 'Versteckt', false), section('s3', 'services', 'Leistungen'), section('s4', 'faq', 'Fragen')],
};

const originalScrollIntoView = Element.prototype.scrollIntoView;
beforeEach(() => {
  stackSectionRects();
  Element.prototype.scrollIntoView = jest.fn(); // jsdom has none: a move by button scrolls
});
afterEach(() => {
  jest.restoreAllMocks();
  Element.prototype.scrollIntoView = originalScrollIntoView;
});

const renderSortable = (onReorder = jest.fn(), page = PAGE) =>
  render(<PageRenderer mode="preview" editable page={page} onSectionsChange={jest.fn()} onReorder={onReorder} />);

const handles = () => screen.getAllByRole('button', { name: /^Section \d+ verschieben$/ });
const button = (place: number, direction: string) => screen.getByRole('button', { name: `Section ${place} nach ${direction} verschieben` });

describe('PageRenderer, moving sections', () => {
  it('gives every drawn section a handle, numbered in the order drawn, with German instructions', () => {
    const { container } = renderSortable();

    expect(handles().map((handle) => handle.getAttribute('aria-label'))).toEqual([
      'Section 1 verschieben',
      'Section 2 verschieben',
      'Section 3 verschieben',
    ]);
    for (const handle of handles()) {
      expect(handle).toHaveAttribute('aria-roledescription', 'sortable');
      expect(document.getElementById(handle.getAttribute('aria-describedby')!)).toHaveTextContent(
        'Zum Verschieben die Leertaste drücken, mit den Pfeiltasten bewegen, mit der Leertaste ablegen, mit Escape abbrechen.',
      );
    }
    // The site's stylesheets ask for the sections of the alternation as children of their wrapper.
    expect(container.querySelectorAll('[data-section-parity] > section')).toHaveLength(2);
  });

  it('Space, ArrowDown, Space on the first handle moves the first section to the place of the second', async () => {
    const onReorder = jest.fn();
    renderSortable(onReorder);

    await pressToDrag(handles()[0], 'ArrowDown', 'Space');

    expect(onReorder.mock.calls).toEqual([['s1', 's3']]);
  });

  // Moving without dragging and without a keyboard (WCAG 2.5.7).
  it('gives every drawn section a button up and one down, to the places of its drawn neighbours', () => {
    const onReorder = jest.fn();
    renderSortable(onReorder);

    // The hidden section between the two is no neighbour.
    fireEvent.click(button(1, 'unten'));
    fireEvent.click(button(2, 'oben'));
    expect(onReorder.mock.calls).toEqual([['s1', 's3'], ['s3', 's1']]);

    // The ends lead nowhere.
    for (const end of [button(1, 'oben'), button(3, 'unten')]) {
      expect(end).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(end);
    }
    expect(onReorder).toHaveBeenCalledTimes(2);
    // Two scrolls for each move. What moves nothing scrolls nowhere.
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(4);
  });

  // A full-height hero among short banners. A keyboard move lines up an edge of the section with the same edge of its target, so the
  // centre of the tall one stays near its own place, and it still covers places it has passed.
  const FOUR = { ...PAGE, sections: [...PAGE.sections, section('s5', 'cta', 'Los')] };
  it.each([
    ['a tall section down', [500, 120, 120, 120], 0, ['ArrowDown'], ['s1', 's3']],
    ['a tall section down three places', [500, 120, 120, 120], 0, ['ArrowDown', 'ArrowDown', 'ArrowDown'], ['s1', 's5']],
    ['a tall section up', [120, 500, 120, 120], 1, ['ArrowUp'], ['s3', 's1']],
    ['a short section up past a tall one', [500, 120, 120, 120], 1, ['ArrowUp'], ['s3', 's1']],
    ['a tall section down, back, and up past its own place', [120, 500, 120, 120], 1, ['ArrowDown', 'ArrowUp', 'ArrowUp'], ['s3', 's1']],
  ] as const)('moves %s', async (_, heights, from, arrows, move) => {
    stackSectionRects([...heights]);
    const onReorder = jest.fn();
    renderSortable(onReorder, FOUR);

    await pressToDrag(handles()[from], ...arrows, 'Space');

    expect(onReorder.mock.calls).toEqual([[...move]]);
  });

  it('moves nothing when the move is cancelled with Escape, or the section is dropped where it was', async () => {
    const onReorder = jest.fn();
    renderSortable(onReorder);

    await pressToDrag(handles()[0], 'ArrowDown', 'Escape');
    await pressToDrag(handles()[0], 'Space');

    expect(onReorder).not.toHaveBeenCalled();
  });

  it('picks nothing up for a space typed into a field or an input of a section', async () => {
    const onReorder = jest.fn();
    renderSortable(onReorder);

    await pressToDrag(screen.getByText('Held'), 'ArrowDown', 'Space');
    await pressToDrag(screen.getByLabelText('Eingabe Held'), 'ArrowDown', 'Space');
    expect(onReorder).not.toHaveBeenCalled();

    // Control: the same keys from a handle do move.
    await pressToDrag(handles()[0], 'ArrowDown', 'Space');
    expect(onReorder).toHaveBeenCalledTimes(1);
  });

  // Each case misses exactly one of the things moving takes.
  it.each([
    ['the site', { mode: 'live', editable: true, onSectionsChange: () => {}, onReorder: () => {} }],
    ['a preview that is not editable', { mode: 'preview', onSectionsChange: () => {}, onReorder: () => {} }],
    ['an editable preview with nowhere to send the edits', { mode: 'preview', editable: true, onReorder: () => {} }],
    ['an editable preview with nowhere to send a move', { mode: 'preview', editable: true, onSectionsChange: () => {} }],
  ] as const)('gives %s no controls and no wrapper', (_, props) => {
    const { container } = render(<PageRenderer {...props} page={PAGE} onVariantChange={() => {}} onRemoveSection={() => {}} onDuplicateSection={() => {}} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(container.querySelector('.pe-section')).toBeNull();
    expect(container.querySelector('[aria-live]')).toBeNull();
  });
});

// Every move is read out, in German (spec §4). Two live regions: dnd-kit's for a drag, one of our own for the buttons.
describe('PageRenderer, reading out a move', () => {
  /** What the region of dnd-kit holds, then that of the buttons. */
  const said = () => screen.getAllByRole('status').map((region) => region.textContent);

  // A screen reader reads only what changes in a region it already knows.
  it('has both regions in place, empty, before anything moves', () => {
    renderSortable();

    expect(said()).toEqual(['', '']);
  });

  it('says the new place with every arrow of a keyboard drag, from the pickup to the drop', async () => {
    renderSortable();

    await pressToDrag(handles()[0]);
    expect(said()).toEqual(['Section an Position 1 von 3 aufgenommen.', '']);
    // Back to its own place is a move as well. The hidden section is not counted.
    for (const [code, place] of [['ArrowDown', 2], ['ArrowUp', 1], ['ArrowDown', 2]] as const) {
      await pressKey(document.body, code);
      expect(said()).toEqual([`Section an Position ${place} von 3`, '']);
    }
    // The drop is confirmed: without new words it would not be heard that the section has landed.
    await pressKey(document.body, 'Space');
    expect(said()).toEqual(['Section an Position 2 von 3 abgelegt.', '']);
  });

  it('confirms a drop without a move', async () => {
    renderSortable();

    await pressToDrag(handles()[0], 'Space');

    expect(said()).toEqual(['Section an Position 1 von 3 abgelegt.', '']);
  });

  // A held Enter on another button moves the focus to a handle, and its repeats arrive there (#47).
  it.each(['Enter', 'Space'])('picks nothing up for a repeated %s on a handle', async (code) => {
    const repeat = async (key: string) => {
      fireEvent.keyDown(handles()[0], { code: key, repeat: true });
      await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
    };
    renderSortable();

    await repeat(code);
    expect(said()).toEqual(['', '']);

    // Control: the same key pressed anew does pick up, and a held arrow then still moves.
    await pressKey(handles()[0], code);
    expect(said()).toEqual(['Section an Position 1 von 3 aufgenommen.', '']);
    await repeat('ArrowDown');
    expect(said()).toEqual(['Section an Position 2 von 3', '']);
    await pressKey(document.body, 'Escape');
  });

  it('says where the section is back at when a drag is cancelled', async () => {
    renderSortable();

    await pressToDrag(handles()[0], 'ArrowDown', 'Escape');

    expect(said()).toEqual(['Verschieben abgebrochen, Section an Position 1 von 3.', '']);
  });

  it.each([['unten', 1, 2], ['oben', 3, 2]] as const)('says the new place after a move by the button %s, once', (direction, from, to) => {
    renderSortable();

    fireEvent.click(button(from, direction));

    expect(said()).toEqual(['', `Section an Position ${to} von 3`]);
  });

  it('says nothing for a button at an end', () => {
    renderSortable();

    fireEvent.click(button(1, 'oben'));

    expect(said()).toEqual(['', '']);
  });

  // Words that are the same as the last ones have to change the region all the same, or they are not read.
  it('says the same move twice in a row with a new node', () => {
    renderSortable(); // the page does not change here, so the same button says the same twice
    const words = () => screen.getByText('Section an Position 2 von 3');

    fireEvent.click(button(1, 'unten'));
    const first = words();
    fireEvent.click(button(1, 'unten'));

    expect(words()).not.toBe(first);
  });
});
