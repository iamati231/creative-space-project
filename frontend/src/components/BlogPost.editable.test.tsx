import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import BlogPost from './BlogPost';
import { fieldNames, renderEditing, setTextAndBlur } from '../sections/editingTestUtils';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

const content = {
  title: 'Neustart',
  date: '3. Mai',
  author: 'Kim',
  excerpt: 'Kurz gesagt',
  content: 'Erste Zeile\nZweite Zeile',
};
// accessible name, path, stored text
const FIELDS = [
  ['Titel', 'title', content.title],
  ['Datum', 'date', content.date],
  ['Autor', 'author', content.author],
];

const onChange = jest.fn();
const body = () => screen.getByRole('textbox', { name: 'Beitragstext' });
const backButton = () => screen.getByRole('button', { name: /Zurück/ });
const goBack = () => fireEvent.click(backButton());

beforeEach(() => {
  onChange.mockClear();
  mockNavigate.mockClear();
});

describe('blog-post inline editing', () => {
  it('adds nothing editable with editing off, shows the stored texts and goes back', () => {
    const { container } = render(<BlogPost variant="default" content={content} />);
    expect(container.querySelector('[contenteditable]')).toBeNull();
    for (const [, , stored] of FIELDS) expect(container.textContent).toContain(stored);
    expect(container.querySelector('.blog-article-content')!.textContent).toBe(content.content);
    expect(backButton()).not.toHaveAttribute('aria-disabled');
    goBack();
    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });

  it('does not leave the editor by the back button, and says that it is inert', () => {
    renderEditing(<BlogPost variant="default" content={content} />, onChange);
    expect(backButton()).toHaveAttribute('aria-disabled', 'true');
    goBack();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each(FIELDS)('reports a blur on "%s" as %s', (name, path, stored) => {
    renderEditing(<BlogPost variant="default" content={content} />, onChange);
    const field = screen.getByRole('textbox', { name });
    expect(field.textContent).toBe(stored);
    setTextAndBlur(field, 'Neu');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('keeps line breaks in the body, as the site does', () => {
    renderEditing(<BlogPost variant="default" content={content} />, onChange);
    const field = body();
    expect(field.textContent).toBe(content.content);
    expect(field).toHaveAttribute('aria-multiline', 'true');
    // jsdom has no innerText. A browser's has the line breaks of the typing, and one of its own at the end.
    field.textContent = 'EinsZwei';
    Object.defineProperty(field, 'innerText', { value: 'Eins\nZwei\n' });
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('content', 'Eins\nZwei');
  });

  it('shows the excerpt for an empty body, and writes nothing until it is changed', () => {
    renderEditing(<BlogPost variant="default" content={{ ...content, content: '' }} />, onChange);
    expect(body().textContent).toBe(content.excerpt);
    fireEvent.blur(body());
    expect(onChange).not.toHaveBeenCalled();
    setTextAndBlur(body(), 'Neu');
    expect(onChange).toHaveBeenCalledWith('content', 'Neu');
  });

  it('offers every field for empty content', () => {
    renderEditing(<BlogPost variant="default" content={{}} />, onChange);
    expect(fieldNames()).toEqual(['Titel', 'Datum', 'Autor', 'Beitragstext']);
  });
});
