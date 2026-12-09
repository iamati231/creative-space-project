import React from 'react';
import { render, screen } from '@testing-library/react';
import AOS from 'aos';
import Hero from './Hero';

jest.mock('aos', () => ({ init: jest.fn(), refresh: jest.fn() }));

const content = { title: 'Hello', subtitle: 'World', buttons: {} };

test('Hero does not call AOS.init (AOS is initialized globally in App)', () => {
  render(<Hero content={content} variant="default" />);
  expect(AOS.init).not.toHaveBeenCalled();
});

test('Hero shows the content it is given', () => {
  render(<Hero content={content} variant="default" />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hello');
  expect(screen.getByText('World')).toBeInTheDocument();
});
