import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Gallery from './Gallery';
import { renderEditing } from '../sections/editingTestUtils';
import type { SectionProps } from '../sections/types';

const content = {
  sectionTitle: 'Einblicke',
  images: [
    { src: '/a.jpg', alt: 'Büro' },
    { src: '/b.jpg', alt: 'Team' },
    { src: '/c.jpg', alt: 'Werkstatt' },
  ],
};

const VARIANTS: SectionProps<'gallery'>['variant'][] = ['grid', 'masonry', 'lightbox'];

const onChange = jest.fn();
const fieldNames = () => screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));

beforeEach(() => onChange.mockClear());

describe.each(VARIANTS)('gallery/%s inline editing', (variant) => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<Gallery variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
    // The images of the lightbox are the buttons that open it.
    expect(container.querySelectorAll('button')).toHaveLength(variant === 'lightbox' ? 3 : 0);
  });

  it('reports a blur on the title as sectionTitle', () => {
    renderEditing(<Gallery variant={variant} content={content} />, onChange);
    const field = screen.getByRole('textbox', { name: 'Abschnittstitel' });
    expect(field.textContent).toBe('Einblicke');
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('sectionTitle', 'Neu');
  });

  it('offers the title, and nothing to add, for empty content', () => {
    renderEditing(<Gallery variant={variant} content={{}} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel']);
    // A new image could never get its `src`: there is no image editor.
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('removes and moves images with controls that are in no button', () => {
    const { container } = renderEditing(<Gallery variant={variant} content={content} />, onChange);
    const [first, second, third] = content.images;
    expect(container.querySelectorAll('figure')).toHaveLength(3);
    expect(container.querySelector('.gallery-grid__item--btn, button button')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hinzufügen' })).toBeNull();

    const image = within(screen.getByAltText('Team').closest('figure')!);
    fireEvent.click(image.getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('images', [first, third]);
    fireEvent.click(image.getByRole('button', { name: 'Nach oben verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('images', [second, first, third]);
  });
});

it('opens what is now the first image in the lightbox after the first one was removed', () => {
  const { container, rerender } = render(<Gallery variant="lightbox" content={content} />);
  const openFirst = () => fireEvent.click(container.querySelector('.gallery-grid__item--btn')!);
  openFirst();
  fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
  rerender(<Gallery variant="lightbox" content={{ ...content, images: content.images.slice(1) }} />);
  openFirst();
  expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute('src', '/b.jpg');
});
