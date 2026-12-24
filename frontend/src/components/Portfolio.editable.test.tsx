import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Portfolio from './Portfolio';
import { renderEditing } from '../sections/editingTestUtils';
import type { SectionProps } from '../sections/types';

const content = {
  sectionTitle: 'Arbeiten',
  slides: [
    { title: 'Alpha', subtitle: 'Web', tag: 'Design', bg: '/1.jpg' },
    { title: 'Beta', subtitle: 'App', tag: 'Code', bg: '/2.jpg' },
    { title: 'Gamma', subtitle: 'Foto', tag: 'Bild', bg: '/3.jpg' },
  ],
};
const NEW_ITEM = { title: '', subtitle: '', tag: '' };

const VARIANTS: SectionProps<'portfolio'>['variant'][] = ['default', 'grid', 'masonry', 'featured'];
// accessible name, position among the fields of that name, path, stored text
const FIELDS: [string, number, string, string][] = [
  ['Abschnittstitel', 0, 'sectionTitle', 'Arbeiten'],
  ['Projekttitel', 0, 'slides.0.title', 'Alpha'],
  ['Projektuntertitel', 1, 'slides.1.subtitle', 'App'],
  ['Schlagwort', 2, 'slides.2.tag', 'Bild'],
];

const onChange = jest.fn();
const fieldNames = () => screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));

beforeEach(() => onChange.mockClear());

describe.each(VARIANTS)('portfolio/%s inline editing', (variant) => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(<Portfolio variant={variant} content={content} />);
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
    // Only the featured project shows its texts without hover.
    expect(container.querySelectorAll('.portfolio-card__overlay--always')).toHaveLength(variant === 'featured' ? 1 : 0);
  });

  it.each(FIELDS)('reports a blur on "%s" %i as %s', (name, index, path, stored) => {
    renderEditing(<Portfolio variant={variant} content={content} />, onChange);
    const field = screen.getAllByRole('textbox', { name })[index];
    expect(field.textContent).toBe(stored);
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(path, 'Neu');
  });

  it('offers the title and a way to add a first slide for empty content', () => {
    renderEditing(<Portfolio variant={variant} content={{}} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel']);
    add();
    expect(onChange).toHaveBeenCalledWith('slides', [NEW_ITEM]);
  });

  it('offers every text field of a slide that is still empty', () => {
    renderEditing(<Portfolio variant={variant} content={{ slides: [NEW_ITEM] }} />, onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel', 'Schlagwort', 'Projekttitel', 'Projektuntertitel']);
  });

  it('adds, removes and moves slides with controls that stay visible', () => {
    const { container } = renderEditing(<Portfolio variant={variant} content={content} />, onChange);
    const [first, second, third] = content.slides;
    // The last slide: in the featured layout one of those after the featured one.
    const item = within(screen.getByText('Gamma').closest<HTMLElement>('.portfolio-card, .slide')!);
    // The card clips what stands beside its overlay, and an overlay without `--always` shows on hover only.
    expect(item.getByRole('button', { name: 'Entfernen' }).closest('.portfolio-card__overlay, .slide-content')).not.toBeNull();
    expect(container.querySelector('.portfolio-card__overlay:not(.portfolio-card__overlay--always)')).toBeNull();

    fireEvent.click(item.getByRole('button', { name: 'Entfernen' }));
    expect(onChange).toHaveBeenLastCalledWith('slides', [first, second]);
    fireEvent.click(item.getByRole('button', { name: 'Nach oben verschieben' }));
    expect(onChange).toHaveBeenLastCalledWith('slides', [first, third, second]);
    add();
    expect(onChange).toHaveBeenLastCalledWith('slides', [first, second, third, NEW_ITEM]);
  });
});

describe('portfolio slider while editing', () => {
  const shown = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('.slide')).findIndex((slide) => slide.classList.contains('active'));

  afterEach(() => jest.useRealTimers());

  it('is no image to assistive technology, which would hide its fields', () => {
    const { container } = renderEditing(<Portfolio variant="default" content={content} />, onChange);
    expect(container.querySelector('[role="img"]')).toBeNull();
  });

  it('does not advance by itself, also not after the mouse has left it', () => {
    jest.useFakeTimers();
    const { container } = renderEditing(<Portfolio variant="default" content={content} />, onChange);
    const wrapper = container.querySelector('.slider-wrapper')!;
    act(() => { jest.advanceTimersByTime(10_000); });
    fireEvent.mouseEnter(wrapper);
    fireEvent.mouseLeave(wrapper);
    act(() => { jest.advanceTimersByTime(10_000); });
    expect(shown(container)).toBe(0);
  });

  it('keeps arrows and dots, and still shows a slide after the shown last one is removed', () => {
    const { container, rerender } = renderEditing(<Portfolio variant="default" content={content} />, onChange);
    fireEvent.click(container.querySelectorAll('.slider-dot')[2]);
    expect(shown(container)).toBe(2);

    rerender(<Portfolio variant="default" content={{ ...content, slides: content.slides.slice(0, 2) }} />);
    expect(container.querySelectorAll('.slide.active')).toHaveLength(1);
    expect(shown(container)).toBe(1);
    fireEvent.click(container.querySelectorAll('.slider-btn')[1]);
    expect(shown(container)).toBe(0);
  });
});
