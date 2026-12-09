import React from 'react';
import { render, screen } from '@testing-library/react';
import ResponsiveImage from './ResponsiveImage';

describe('ResponsiveImage', () => {
  // Suite-wide collector, asserted by the last test. A plain function rather than a jest
  // spy: CRA sets resetMocks, which clears spy calls before every test, and React dedupes
  // unknown-prop warnings per prop name, so only the first offending render ever logs.
  const logged: string[] = [];
  const originalError = console.error;
  beforeAll(() => {
    console.error = (...args: unknown[]) => {
      logged.push(String(args[0]));
    };
  });
  afterAll(() => {
    console.error = originalError;
  });

  test('defaults to lazy loading with no fetchpriority and no srcset', () => {
    render(<ResponsiveImage src="/a.jpg" alt="A" width={400} height={300} />);
    const img = screen.getByAltText('A');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).not.toHaveAttribute('fetchpriority');
    expect(img).not.toHaveAttribute('srcset');
    expect(img).not.toHaveAttribute('sizes');
  });

  test('priority images are eager with fetchpriority=high', () => {
    render(<ResponsiveImage src="/a.jpg" alt="Hero" priority width={400} height={300} />);
    const img = screen.getByAltText('Hero');
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('fetchpriority', 'high');
  });

  test('reserves space via width/height attributes', () => {
    render(<ResponsiveImage src="/a.jpg" alt="A" width={400} height={300} />);
    const img = screen.getByAltText('A');
    expect(img).toHaveAttribute('width', '400');
    expect(img).toHaveAttribute('height', '300');
  });

  test('reserves space via aspect-ratio when intrinsic size is unknown', () => {
    render(<ResponsiveImage src="/a.jpg" alt="A" aspectRatio="16 / 9" />);
    const img = screen.getByAltText('A');
    expect(img.style.aspectRatio).toBe('16 / 9');
    expect(img).not.toHaveAttribute('width');
    expect(img).not.toHaveAttribute('height');
  });

  test('forwards srcSet/sizes only when provided', () => {
    render(
      <ResponsiveImage
        src="/a.jpg"
        alt="A"
        width={400}
        height={300}
        srcSet="/a-400.jpg 400w, /a-800.jpg 800w"
        sizes="(max-width: 600px) 400px, 800px"
      />
    );
    const img = screen.getByAltText('A');
    expect(img).toHaveAttribute('srcset', '/a-400.jpg 400w, /a-800.jpg 800w');
    expect(img).toHaveAttribute('sizes', '(max-width: 600px) 400px, 800px');
  });

  test('passes className through', () => {
    render(<ResponsiveImage src="/a.jpg" alt="A" priority width={1} height={1} className="x" />);
    expect(screen.getByAltText('A')).toHaveClass('x');
  });

  // Must stay last: it inspects everything the renders above logged.
  test('logged no React warnings across all renders above', () => {
    expect(logged).toEqual([]);
  });
});
