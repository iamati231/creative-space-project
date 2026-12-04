import React from 'react';
import { render } from '@testing-library/react';
import Portfolio from './Portfolio';

jest.mock('../context/ContentContext', () => ({
  useContent: () => ({
    portfolio: {
      sectionTitle: 'Portfolio',
      slides: [
        { title: 'Project Alpha', subtitle: 'Web Design', bg: '/img1.jpg', tag: 'Design' },
        { title: '', subtitle: 'Mobile App', bg: '/img2.jpg', tag: 'Dev' },
        { title: '', subtitle: '', bg: '/img3.jpg', tag: 'Photo' },
      ],
    },
  }),
}));

test('each portfolio slide has a non-empty aria-label', () => {
  const { container } = render(<Portfolio />);
  const slides = container.querySelectorAll('.slide');
  expect(slides.length).toBe(3);
  slides.forEach((slide, i) => {
    const label = slide.getAttribute('aria-label');
    expect(label).toBeTruthy();
    expect(label!.length).toBeGreaterThan(0);
    // fallback index label for slides with no title/subtitle
    if (i === 2) expect(label).toMatch(/Portfolio item/);
  });
});

test('portfolio slides have role="img"', () => {
  const { container } = render(<Portfolio />);
  const slides = container.querySelectorAll('[role="img"]');
  expect(slides.length).toBe(3);
});
