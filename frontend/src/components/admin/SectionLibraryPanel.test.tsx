/**
 * The section library of the page editor (#47, spec §1.1): every variant of every type that can be added, each as a live tile with a
 * button that names it, in a modal dialog.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import SectionLibraryPanel from './SectionLibraryPanel';

const { parseRules } = require('../../utils/cssRules');

const TILES = [
  'Hero – default', 'Hero – split', 'Hero – editorial', 'Hero – bento',
  'Über uns – default', 'Über uns – editorial', 'Über uns – statistics',
  'Leistungen – default', 'Leistungen – bento', 'Leistungen – list', 'Leistungen – split',
  'Portfolio – default', 'Portfolio – grid', 'Portfolio – masonry', 'Portfolio – featured',
  'Blog – default', 'Blog – magazine', 'Blog – featured',
  'Kontakt – default', 'Kontakt – minimal', 'Kontakt – full-width',
  'Eigener Inhalt – text', 'Eigener Inhalt – cards',
  'Galerie – grid', 'Galerie – masonry', 'Galerie – lightbox',
  'Text – default',
  'Handlungsaufruf – default',
  'Zeitleiste – default',
  'Kundenstimmen – grid', 'Kundenstimmen – featured',
  'Häufige Fragen – accordion', 'Häufige Fragen – split',
];

const originalScrollIntoView = Element.prototype.scrollIntoView;
afterEach(() => {
  Element.prototype.scrollIntoView = originalScrollIntoView; // jsdom has none
});

/** As in the app, under StrictMode, which runs effects twice. */
const open = (hasContact = false) => {
  const onChoose = jest.fn();
  const onClose = jest.fn();
  render(<SectionLibraryPanel hasContact={hasContact} onChoose={onChoose} onClose={onClose} />, { wrapper: React.StrictMode });
  return { onChoose, onClose };
};
const dialog = () => screen.getByRole('dialog', { name: 'Section hinzufügen' }) as HTMLDialogElement;
const tiles = () => screen.getAllByRole('button', { name: / – / });

it('is a modal dialog that takes the focus', () => {
  const showModal = jest.spyOn(HTMLDialogElement.prototype, 'showModal');

  const { onClose } = open();

  expect(showModal).toHaveBeenCalled();
  expect(dialog()).toHaveAttribute('open');
  expect(screen.getByRole('button', { name: 'Schließen' })).toHaveFocus();
  expect(onClose).not.toHaveBeenCalled();
  showModal.mockRestore();
});

it('lists every variant of the 13 types that can be added, and none of header, footer or blog-post', () => {
  open();

  expect(TILES).toHaveLength(33);
  expect(tiles().map((tile) => tile.textContent)).toEqual(TILES);
  // Grouped under the name of the type.
  expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(
    Array.from(new Set(TILES.map((tile) => tile.split(' – ')[0]))),
  );
});

it('draws every tile without an error: a thumbnail beside its button, not in it', () => {
  const error = jest.spyOn(console, 'error');

  open();

  expect(document.querySelectorAll('.pe-thumbnail section')).toHaveLength(33);
  for (const tile of tiles()) {
    expect(tile.parentElement!.querySelector(':scope > .pe-thumbnail')).not.toBeNull();
    expect(tile.querySelector('.pe-thumbnail')).toBeNull();
  }
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});

// A tile shows a section as the site draws it: no rule of the dialog's own headings, texts or buttons may reach into it.
it('styles nothing inside the pictures', () => {
  open();
  const inside = Array.from(document.querySelectorAll('.pe-thumbnail *'));
  const own = parseRules(fs.readFileSync(path.join(__dirname, 'PageEditor.css'), 'utf8'))
    .flatMap((rule: { selector: string }) => rule.selector.split(','))
    .map((selector: string) => selector.trim().replace(':where(.admin-layout) ', '').replace(/::?(after|before|backdrop|focus-visible|hover)\b/g, ''))
    .filter((selector: string) => /\.pe-(library|tile)/.test(selector));

  expect(own.length).toBeGreaterThan(5);
  expect(own.filter((selector: string) => inside.some((element) => element.matches(selector)))).toEqual([]);
});

it('says under Portfolio and Galerie that a new section stays empty, and describes each of their tiles with it', () => {
  const NOTE = 'Bilder lassen sich im Editor noch nicht hinzufügen; die neue Section bleibt leer.';

  open();

  expect(screen.getAllByText(NOTE).map((note) => note.previousElementSibling!.textContent)).toEqual(['Portfolio', 'Galerie']);
  for (const tile of tiles()) {
    expect(tile).toHaveAccessibleDescription(/^(Portfolio|Galerie) –/.test(tile.textContent!) ? NOTE : '');
  }
});

// A held Enter repeats: after the press that opened the library, "Schließen" has the focus and would be clicked at once.
it('lets a repeated Enter do nothing', () => {
  open();

  for (const button of [screen.getByRole('button', { name: 'Schließen' }), tiles()[0]]) {
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(button, { key: 'Tab', repeat: true })).toBe(true);
  }
});

it('keeps the heading and "Schließen" out of the list, which is what scrolls', () => {
  open();

  expect(screen.getByRole('button', { name: 'Schließen' }).closest('.pe-library-list')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Section hinzufügen' }).closest('.pe-library-list')).toBeNull();
  expect(tiles().filter((tile) => !tile.closest('.pe-library-list'))).toEqual([]);
});

// The browser brings only the focused button into view: going back, the picture of its tile would stay above the list.
it('brings the whole tile of a focused button into view', () => {
  Element.prototype.scrollIntoView = jest.fn();
  open();
  const button = screen.getByRole('button', { name: 'Zeitleiste – default' });

  act(() => button.focus());

  expect((Element.prototype.scrollIntoView as jest.Mock).mock.instances).toEqual([button.parentElement]);
  expect((Element.prototype.scrollIntoView as jest.Mock).mock.calls).toEqual([[{ block: 'nearest' }]]);
});

it('calls onChoose with the type and the variant of a clicked tile', () => {
  const { onChoose } = open();

  fireEvent.click(screen.getByRole('button', { name: 'Galerie – masonry' }));

  expect(onChoose.mock.calls).toEqual([['gallery', 'masonry']]);
});

// The contact form has fixed element ids, so a page can hold one only.
it('offers no contact tile for a page that has a contact section, and says why', () => {
  open(true);

  expect(tiles()).toHaveLength(30);
  expect(screen.queryByRole('button', { name: /^Kontakt/ })).toBeNull();
  expect(dialog()).toHaveTextContent('Kontakt: Die Seite hat schon ein Kontaktformular.');
});

it('says nothing about the contact form where the page has none', () => {
  open();

  expect(dialog()).not.toHaveTextContent('schon ein Kontaktformular');
});

it.each([
  ['the Schließen button', () => fireEvent.click(screen.getByRole('button', { name: 'Schließen' }))],
  // What Escape ends in: the browser closes a modal dialog, which says so.
  ['the browser closing it', () => act(() => dialog().close())],
])('calls onClose on %s', (_, close) => {
  const { onClose, onChoose } = open();

  close();

  expect(onClose).toHaveBeenCalled();
  expect(onChoose).not.toHaveBeenCalled();
});
