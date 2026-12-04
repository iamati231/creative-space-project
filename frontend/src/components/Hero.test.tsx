import React from 'react';
import { render } from '@testing-library/react';
import AOS from 'aos';
import Hero from './Hero';

jest.mock('aos', () => ({ init: jest.fn(), refresh: jest.fn() }));
jest.mock('../context/ContentContext', () => ({
  useContent: () => ({
    hero: { title: 'Hello', subtitle: 'World', buttons: {} },
  }),
}));

test('Hero does not call AOS.init (AOS is initialized globally in App)', () => {
  render(<Hero />);
  expect(AOS.init).not.toHaveBeenCalled();
});
