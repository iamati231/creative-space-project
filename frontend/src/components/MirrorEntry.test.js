import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MirrorEntry from './MirrorEntry';

jest.mock('./MainSite', () => ({ __esModule: true, default: () => <div data-testid="site" /> }));
jest.mock('./MirrorPage', () => ({ __esModule: true, default: ({ slug }) => <div data-testid="mirror" data-slug={slug} /> }));

const at = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <MirrorEntry />
    </MemoryRouter>,
  );

describe('MirrorEntry', () => {
  it('draws the site at /', () => {
    at('/');
    expect(screen.getByTestId('site')).toBeInTheDocument();
    expect(screen.queryByTestId('mirror')).toBeNull();
  });

  it('draws the page of the slug at /?mirror=<slug>', () => {
    at('/?mirror=kontakt');
    expect(screen.getByTestId('mirror')).toHaveAttribute('data-slug', 'kontakt');
    expect(screen.queryByTestId('site')).toBeNull();
  });

  it('draws the site when the slug is empty, and ignores other query parameters', () => {
    at('/?mirror=&x=1');
    expect(screen.getByTestId('site')).toBeInTheDocument();
  });
});
