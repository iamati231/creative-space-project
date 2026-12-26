/**
 * A link from another page (`/#about`, from the header or footer of a CMS page) names a section that the home page draws only now.
 */
import React from 'react';
import { render } from '@testing-library/react';
import MainSite from './MainSite';

let mockContent: any;
jest.mock('../context/ContentContext', () => ({ useContent: () => mockContent }));
jest.mock('../context/SettingsContext', () => ({ useSettings: () => ({ getFeatureEnabled: (_key: string, fallback: boolean) => fallback }) }));
jest.mock('./Header', () => ({ __esModule: true, default: () => null }));
jest.mock('./Footer', () => ({ __esModule: true, default: () => null }));
jest.mock('../sections/SectionRenderer', () => ({ SectionRenderer: ({ anchor }: any) => <section id={anchor} /> }));

let scrolled: string[];
beforeAll(() => {
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolled.push(this.id);
  };
});
beforeEach(() => {
  scrolled = [];
});
afterEach(() => window.history.replaceState(null, '', '/'));

it('brings the section the address names into view, once the content is there, and only then', () => {
  window.history.replaceState(null, '', '/#about');
  mockContent = { isLoading: true };
  const { rerender } = render(<MainSite />);
  expect(scrolled).toEqual([]);

  mockContent = { isLoading: false };
  rerender(<MainSite />);
  expect(scrolled).toEqual(['about']);

  // A later load (another language) must not pull the visitor back there.
  mockContent = { isLoading: true };
  rerender(<MainSite />);
  mockContent = { isLoading: false };
  rerender(<MainSite />);
  expect(scrolled).toEqual(['about']);
});

it('stays where it is without a section in the address', () => {
  mockContent = { isLoading: false };
  render(<MainSite />);

  expect(scrolled).toEqual([]);
});
