/**
 * A section of the editable preview is copied behind itself by a button (#47): the focus and the view go to the copy.
 */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { PageRenderer } from './PageRenderer';
import { duplicateSection } from './sectionOps';

jest.mock('./SectionRenderer', () => {
  const React = require('react');
  return { SectionRenderer: (props: any) => React.createElement('section', { id: props.anchor }, props.content.title) };
});

const section = (id: string, type: string, visible = true) => ({ id, type, variant: 'default', visible, anchor: id, content: { title: id } }) as any;
// Drawn: s1, s3 and s4, at the places 1 to 3.
const SECTIONS = [section('s1', 'hero'), section('s2', 'about', false), section('s3', 'services'), section('s4', 'faq')];

/** The editor's part: it holds the sections and puts the copy behind the original. */
function Editor({ sections, onDuplicateSection = () => {} }: { sections: any[]; onDuplicateSection?: (sectionId: string) => void }) {
  const [list, setList] = useState(sections);
  return (
    <PageRenderer
      mode="preview"
      editable
      page={{ slug: 'home', title: 'Start', type: 'STANDARD', sections: list }}
      onSectionsChange={() => {}}
      onReorder={() => {}}
      onDuplicateSection={(id) => {
        onDuplicateSection(id);
        setList((old) => {
          const at = old.findIndex((s) => s.id === id);
          return [...old.slice(0, at + 1), duplicateSection(old[at], old.map((s) => s.anchor)), ...old.slice(at + 1)];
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

const duplicateButton = (place: number) => screen.getByRole('button', { name: `Section ${place} duplizieren` });
const handle = (place: number) => screen.getByRole('button', { name: `Section ${place} verschieben` });
const names = (pattern: RegExp) => screen.queryAllByRole('button', { name: pattern }).map((button) => button.getAttribute('aria-label'));

describe('PageRenderer, duplicating a section', () => {
  it('puts the focus on the handle of the copy, brings the copy into view and reads out its place', () => {
    const onDuplicateSection = jest.fn();
    const { container } = render(<Editor sections={SECTIONS} onDuplicateSection={onDuplicateSection} />);

    fireEvent.click(duplicateButton(2));

    expect(onDuplicateSection.mock.calls).toEqual([['s3']]);
    expect(Array.from(container.querySelectorAll('section'), (element) => element.id)).toEqual(['s1', 's3', 's3-2', 's4']);
    expect(handle(3)).toHaveFocus();
    const copy = container.querySelector('#s3-2')!.closest('.pe-section');
    expect((Element.prototype.scrollIntoView as jest.Mock).mock.instances).toEqual([copy, handle(3).parentElement]);
    expect(container.querySelector('.pe-announcer')!.textContent).toBe('Section an Position 3 von 4 dupliziert.');
  });

  // The contact form has fixed element ids, so a second one's labels and error texts would point at the first one's fields.
  // A second blog post is never read.
  it('offers no copy of the blog post or the contact form', () => {
    render(<Editor sections={[section('s1', 'blog-post'), section('s2', 'contact'), section('s3', 'hero')]} />);

    expect(names(/duplizieren$/)).toEqual(['Section 3 duplizieren']);
  });

  it('draws a variant choice, a copy button and a removal button only with their handlers', () => {
    render(<PageRenderer mode="preview" editable page={{ slug: 'home', title: 'Start', type: 'STANDARD', sections: SECTIONS }} onSectionsChange={() => {}} onReorder={() => {}} />);

    expect(names(/duplizieren$|entfernen$/)).toEqual([]);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(handle(1)).toBeInTheDocument();
  });
});
