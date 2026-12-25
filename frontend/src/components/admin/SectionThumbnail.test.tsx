/**
 * A tile of the section library (#47, spec §1.1): the real section, drawn small. It is a picture of one, not a second page: nothing in it
 * is read, reached or moving, and a section that fails to draw stays in its tile.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import SectionThumbnail from './SectionThumbnail';
import { definitionOf } from '../../sections/registry';
import { EditModeContext } from '../../sections/EditModeContext';
import type { SectionType } from '../../sections/schema';

const tile = (type: SectionType, variant: any) => (
  <SectionThumbnail type={type} variant={variant} content={definitionOf(type)!.defaultContent(variant)} />
);
const draw = (type: SectionType, variant: string) => render(tile(type, variant)).container;
const frameOf = (container: HTMLElement) => container.firstElementChild as HTMLElement;
const PICTURE = '/placeholder.svg';

it.each([
  ['hero', 'default', '.hero-title'],
  ['faq', 'accordion', '.faq-accordion'],
  ['gallery', 'grid', '.gallery-grid'],
] as const)('draws the real %s section, scaled down into a frame of a fixed size', (type, variant, markup) => {
  const frame = frameOf(draw(type, variant));

  expect(frame).toHaveStyle({ width: '240px', height: '180px', overflow: 'hidden' });
  const scaled = frame.firstElementChild as HTMLElement;
  expect(scaled.style.transform).toBe('scale(0.25)');
  expect(scaled.style.transformOrigin).toBe('top left');
  // As wide as the frame shows it, so that the section fills it.
  expect(scaled.style.width).toBe('400%');
  expect(scaled).toHaveClass('page-preview');
  expect(scaled.querySelector(markup)).not.toBeNull();
});

it('is a picture: not read, not reached by the keyboard and not by the mouse', () => {
  const frame = frameOf(draw('cta', 'default'));

  expect(frame).toHaveAttribute('aria-hidden', 'true');
  // React 18 drops a boolean `inert`, so the attribute is looked for on the element.
  expect(frame).toHaveAttribute('inert');
  expect(frame).toHaveStyle({ pointerEvents: 'none' });
});

it('draws no fields, also beside an editable preview', () => {
  const { container } = render(
    <EditModeContext.Provider value={{ onChange: () => {} }}>{tile('testimonials', 'grid')}</EditModeContext.Provider>,
  );

  expect(container.querySelector('.testimonial-card')).not.toBeNull();
  expect(container.querySelector('[contenteditable], [data-editable], .pe-item-controls, .pe-item-add')).toBeNull();
});

it.each([
  ['gallery', 'grid'],
  ['gallery', 'masonry'],
  ['gallery', 'lightbox'],
  ['portfolio', 'grid'],
  ['portfolio', 'masonry'],
  ['portfolio', 'featured'],
] as const)('has three placeholder pictures for %s %s, which starts without any', (type, variant) => {
  expect(draw(type, variant).querySelectorAll(`img[src="${PICTURE}"]`)).toHaveLength(3);
});

// The default layout moves on every 4 s once there is a second slide.
it('has one placeholder slide for the portfolio default, so that nothing moves on', () => {
  const slides = draw('portfolio', 'default').querySelectorAll<HTMLElement>('.slide');

  expect(slides).toHaveLength(1);
  expect(slides[0].style.backgroundImage).toContain(PICTURE);
});

it('keeps the pictures to itself: the content it is given stays as it is', () => {
  const content = { sectionTitle: 'Galerie', images: [] };
  render(<SectionThumbnail type="gallery" variant="grid" content={content} />);

  expect(content).toEqual({ sectionTitle: 'Galerie', images: [] });
});

it('takes its pictures from a file of the site, as the policy of the site allows no data: address', () => {
  expect(fs.existsSync(path.join(__dirname, '../../../public', PICTURE))).toBe(true);
});

it('keeps a section that fails to draw inside its own tile', () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});

  render(
    <>
      <SectionThumbnail type="hero" variant="default" content={null} />
      <p>Rest der Seite</p>
    </>,
  );

  expect(screen.getByText('Rest der Seite')).toBeInTheDocument();
  expect(error).toHaveBeenCalledWith(expect.stringContaining('thumbnail "hero" (default)'), expect.any(Error));
  error.mockRestore();
});
