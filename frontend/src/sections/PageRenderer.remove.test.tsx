/**
 * A section of the editable preview is removed by a button (#47), after a yes. The focus goes to what took its place: never to
 * the body.
 */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { PageRenderer } from './PageRenderer';

jest.mock('./SectionRenderer', () => {
  const React = require('react');
  return { SectionRenderer: (props: any) => React.createElement('section', { id: props.anchor }, props.content.title) };
});

const section = (id: string, type: string, visible = true) => ({ id, type, variant: 'default', visible, anchor: id, content: { title: id } }) as any;
// Drawn: s1, s3 and s4, at the places 1 to 3.
const SECTIONS = [section('s1', 'hero'), section('s2', 'about', false), section('s3', 'services'), section('s4', 'faq')];

/** The editor's part: it holds the sections and applies the removal. */
function Editor({ sections, type = 'STANDARD', onRemoveSection = () => {} }: {
  sections: any[];
  type?: 'STANDARD' | 'BLOG_POST' | 'BLOG_INDEX';
  onRemoveSection?: (sectionId: string) => void;
}) {
  const [list, setList] = useState(sections);
  return (
    <PageRenderer
      mode="preview"
      editable
      page={{ slug: 'home', title: 'Start', type, sections: list }}
      onSectionsChange={() => {}}
      onReorder={() => {}}
      onRemoveSection={(id) => {
        onRemoveSection(id);
        setList((old) => old.filter((s) => s.id !== id));
      }}
    />
  );
}

const originalScrollIntoView = Element.prototype.scrollIntoView;
let confirm: jest.SpyInstance;
beforeEach(() => {
  Element.prototype.scrollIntoView = jest.fn(); // jsdom has none
  confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  jest.restoreAllMocks();
  Element.prototype.scrollIntoView = originalScrollIntoView;
});

const removeButton = (place: number) => screen.getByRole('button', { name: `Section ${place} entfernen` });
const handle = (place: number) => screen.getByRole('button', { name: `Section ${place} verschieben` });
const drawn = (container: HTMLElement) => Array.from(container.querySelectorAll('section'), (element) => element.id);
const said = (container: HTMLElement) => container.querySelector('.pe-announcer')!.textContent;

describe('PageRenderer, removing a section', () => {
  it('asks "Section wirklich entfernen?" and removes only after a yes; a no leaves everything, the focus included', () => {
    confirm.mockReturnValue(false);
    const onRemoveSection = jest.fn();
    const { container } = render(<Editor sections={SECTIONS} onRemoveSection={onRemoveSection} />);
    const button = removeButton(2);
    button.focus();

    fireEvent.click(button);

    expect(confirm.mock.calls).toEqual([['Section wirklich entfernen?']]);
    expect(onRemoveSection).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
    expect(said(container)).toBe('');

    confirm.mockReturnValue(true);
    fireEvent.click(button);

    expect(onRemoveSection.mock.calls).toEqual([['s3']]);
    expect(drawn(container)).toEqual(['s1', 's4']);
  });

  it('puts the focus on the handle of the section now at that place, in view, and reads the removal out', () => {
    const { container } = render(<Editor sections={SECTIONS} />);

    fireEvent.click(removeButton(2));

    expect(handle(2)).toHaveFocus();
    const scrolled = (Element.prototype.scrollIntoView as jest.Mock).mock.instances;
    expect(scrolled).toEqual([handle(2).closest('.pe-section'), handle(2).parentElement]);
    expect(said(container)).toBe('Section an Position 2 von 3 entfernt.');
  });

  it('after the last one, puts the focus on the handle of the one before it', () => {
    const { container } = render(<Editor sections={SECTIONS} />);

    fireEvent.click(removeButton(3));

    expect(handle(2)).toHaveFocus();
    expect(said(container)).toBe('Section an Position 3 von 3 entfernt.');
  });

  // The sections are still there, and are saved: none of them is shown.
  it('says that no section is visible when all are hidden', () => {
    render(<Editor sections={[section('s1', 'about', false)]} />);

    expect(screen.getByText('Keine sichtbaren Sections.')).toHaveClass('pe-empty');
  });

  it('after the only one, draws no section, says so and puts the focus there', () => {
    const error = jest.spyOn(console, 'error');
    const { container } = render(<Editor sections={[section('s1', 'about')]} />);
    expect(screen.queryByText('Keine sichtbaren Sections.')).toBeNull();

    fireEvent.click(removeButton(1));

    expect(drawn(container)).toEqual([]);
    const empty = screen.getByText('Keine sichtbaren Sections.');
    expect(empty).toHaveClass('pe-empty');
    expect(empty).toHaveFocus();
    expect(said(container)).toBe('Section an Position 1 von 1 entfernt.');
    expect(error).not.toHaveBeenCalled();
  });

  const removable = () => screen.getAllByRole('button', { name: /entfernen$/ }).map((button) => button.getAttribute('aria-label'));
  const POST_AND_CONTACT = [section('s1', 'blog-post'), section('s2', 'contact')];

  // On a BLOG_POST page a removed post would be put back empty, and no other way adds one.
  it('offers no removal for the blog post of a BLOG_POST page', () => {
    render(<Editor type="BLOG_POST" sections={POST_AND_CONTACT} />);

    expect(removable()).toEqual(['Section 2 entfernen']);
  });

  // On another page nothing puts it back, and nothing else removes it.
  it.each(['STANDARD', 'BLOG_INDEX'] as const)('offers the removal of a blog post on a %s page', (type) => {
    render(<Editor type={type} sections={POST_AND_CONTACT} />);

    expect(removable()).toEqual(['Section 1 entfernen', 'Section 2 entfernen']);
  });
});
