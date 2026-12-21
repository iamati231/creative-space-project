/**
 * DOM-structure tests for portfolio variants: grid, masonry, featured.
 * Visual appearance is covered by Playwright visual-regression specs (test.fixme until Linux baselines exist).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import Portfolio from './Portfolio';

const SLIDES = [
  { title: 'Main Project', subtitle: 'Web Design', bg: '/img1.jpg', tag: 'Design' },
  { title: 'Support A',   subtitle: 'Mobile',     bg: '/img2.jpg', tag: 'Dev' },
  { title: 'Support B',   subtitle: 'Photo',      bg: '/img3.jpg', tag: 'Photo' },
];

const content = { sectionTitle: 'Portfolio', slides: SLIDES };

describe('Portfolio grid variant', () => {
  it('renders a list with one item per slide', () => {
    const { container } = render(<Portfolio content={content} variant="grid" />);
    const list = container.querySelector('.portfolio-grid');
    expect(list).toBeInTheDocument();
    expect(list!.querySelectorAll('li').length).toBe(SLIDES.length);
  });

  it('every img has a non-empty alt attribute', () => {
    const { container } = render(<Portfolio content={content} variant="grid" />);
    container.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      expect(img.alt).toBeTruthy();
    });
  });
});

describe('Portfolio masonry variant', () => {
  it('renders a masonry list with one item per slide', () => {
    const { container } = render(<Portfolio content={content} variant="masonry" />);
    const list = container.querySelector('.portfolio-masonry');
    expect(list).toBeInTheDocument();
    expect(list!.querySelectorAll('li').length).toBe(SLIDES.length);
  });

  it('every img has a non-empty alt attribute', () => {
    const { container } = render(<Portfolio content={content} variant="masonry" />);
    container.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      expect(img.alt).toBeTruthy();
    });
  });
});

describe('Portfolio featured variant — DOM order', () => {
  it('the featured project is the first element (no CSS reorder)', () => {
    const { container } = render(<Portfolio content={content} variant="featured" />);
    const featured = container.querySelector('.portfolio-featured');
    expect(featured).toBeInTheDocument();
    // The main card must come before the supporting grid in the DOM
    const main = featured!.querySelector('.portfolio-featured__main');
    const grid = featured!.querySelector('.portfolio-featured__grid');
    expect(main).toBeInTheDocument();
    expect(grid).toBeInTheDocument();
    // compareDocumentPosition: main comes before grid
    expect(main!.compareDocumentPosition(grid!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('renders the first slide as featured and the rest as supporting', () => {
    const { container } = render(<Portfolio content={content} variant="featured" />);
    const main = container.querySelector('.portfolio-featured__main');
    expect(main!.querySelector('img')!.alt).toBe(SLIDES[0].title);
    const supporting = Array.from(container.querySelectorAll('.portfolio-featured__grid img'));
    expect(supporting.length).toBe(SLIDES.length - 1);
    expect((supporting[0] as HTMLImageElement).alt).toBe(SLIDES[1].title);
  });

  it('every img has a non-empty alt attribute', () => {
    const { container } = render(<Portfolio content={content} variant="featured" />);
    container.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      expect(img.alt).toBeTruthy();
    });
  });
});

describe('Portfolio default variant — slider ARIA', () => {
  it('carousel region has role, roledescription, and label', () => {
    const { container } = render(<Portfolio content={content} variant="default" />);
    const region = container.querySelector('[role="region"][aria-roledescription="carousel"]');
    expect(region).toBeInTheDocument();
    expect(region!.getAttribute('aria-label')).toBeTruthy();
  });

  it('prev/next buttons have aria-label', () => {
    const { container } = render(<Portfolio content={content} variant="default" />);
    const btns = Array.from(container.querySelectorAll<HTMLButtonElement>('.slider-btn'));
    expect(btns.length).toBe(2);
    btns.forEach((btn) => expect(btn.getAttribute('aria-label')).toBeTruthy());
  });

  it('dot buttons have aria-label and role="tab"', () => {
    const { container } = render(<Portfolio content={content} variant="default" />);
    const dots = Array.from(container.querySelectorAll<HTMLButtonElement>('.slider-dot'));
    expect(dots.length).toBe(SLIDES.length);
    dots.forEach((dot) => {
      expect(dot.getAttribute('role')).toBe('tab');
      expect(dot.getAttribute('aria-label')).toBeTruthy();
    });
  });
});
