import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Portfolio from './Portfolio';

let mockContent: any = {
  portfolio: {
    sectionTitle: 'Portfolio',
    slides: [
      { title: 'Project Alpha', subtitle: 'Web Design', bg: '/img1.jpg', tag: 'Design' },
      { title: '', subtitle: 'Mobile App', bg: '/img2.jpg', tag: 'Dev' },
      { title: '', subtitle: '', bg: '/img3.jpg', tag: 'Photo' },
    ],
  },
};

jest.mock('../context/ContentContext', () => ({
  useContent: () => mockContent,
}));

beforeEach(() => {
  mockContent = {
    portfolio: {
      sectionTitle: 'Portfolio',
      slides: [
        { title: 'Project Alpha', subtitle: 'Web Design', bg: '/img1.jpg', tag: 'Design' },
        { title: '', subtitle: 'Mobile App', bg: '/img2.jpg', tag: 'Dev' },
        { title: '', subtitle: '', bg: '/img3.jpg', tag: 'Photo' },
      ],
    },
  };
});

test('shows a loading state while content is loading', () => {
  mockContent = { portfolio: { sectionTitle: 'Portfolio', slides: [] }, isLoading: true };
  render(<Portfolio />);
  expect(screen.getByText(/wird geladen/i)).toBeInTheDocument();
});

test('shows an empty state once loaded with no slides', () => {
  mockContent = { portfolio: { sectionTitle: 'Portfolio', slides: [] }, isLoading: false };
  render(<Portfolio />);
  expect(screen.getByText(/keine portfolio-projekte/i)).toBeInTheDocument();
});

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

// #64: a CSS background-image is what triggers the download, so inactive slides must not
// carry one (today only `.slide { display: none }` keeps the browser from fetching them).
test('only the active slide has a background image', () => {
  const { container } = render(<Portfolio />);
  const slides = container.querySelectorAll<HTMLElement>('.slide');
  expect(slides[0].style.backgroundImage).toContain('/img1.jpg');
  expect(slides[1].style.backgroundImage).toBe('');
  expect(slides[2].style.backgroundImage).toBe('');
});

test('advancing hands the background image to the newly active slide', () => {
  const { container } = render(<Portfolio />);
  const [, next] = Array.from(container.querySelectorAll('.slider-btn'));
  fireEvent.click(next);
  const slides = container.querySelectorAll<HTMLElement>('.slide');
  expect(slides[0].style.backgroundImage).toBe('');
  expect(slides[1].style.backgroundImage).toContain('/img2.jpg');
  expect(slides[2].style.backgroundImage).toBe('');
});
