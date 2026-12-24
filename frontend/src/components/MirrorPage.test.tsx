import React from 'react';
import { render, screen } from '@testing-library/react';
import MirrorPage from './MirrorPage';
import { usePage, type PageState } from '../sections/usePage';

jest.mock('../sections/usePage', () => ({ usePage: jest.fn() }));
jest.mock('./Header', () => ({
  __esModule: true,
  default: ({ overHero }: { overHero?: boolean }) => <header data-testid="header" data-over-hero={String(overHero)} />,
}));
jest.mock('./Footer', () => ({ __esModule: true, default: () => <footer data-testid="footer" /> }));
jest.mock('../sections/PageRenderer', () => ({
  PageRenderer: ({ page, mode }: any) => <div data-testid="page" data-mode={mode} data-slug={page.slug} />,
}));

const mockUsePage = usePage as jest.Mock;
const PAGE = { slug: 'home', title: 'Start', type: 'STANDARD', sections: [] };
const ready = (...types: string[]): PageState => ({
  status: 'ready',
  page: { ...PAGE, sections: types.map((type) => ({ id: type, type, visible: true, anchor: type, content: {} })) } as any,
});

function renderPage(slug: string, state: PageState) {
  mockUsePage.mockReturnValue(state);
  return render(<MirrorPage slug={slug} />);
}

describe('MirrorPage', () => {
  it('draws the page of its slug as the site draws its pages, between header and footer', () => {
    const { container } = renderPage('kontakt', { status: 'ready', page: { ...PAGE, slug: 'kontakt' } as any });

    expect(mockUsePage).toHaveBeenCalledWith('kontakt');
    expect(screen.getByTestId('page')).toHaveAttribute('data-mode', 'live');
    expect(screen.getByTestId('page')).toHaveAttribute('data-slug', 'kontakt');
    expect(Array.from(container.children).map((e) => e.getAttribute('data-testid'))).toEqual(['header', 'page', 'footer']);
  });

  it('says so when the page does not exist, and draws no page', () => {
    renderPage('entwurf', { status: 'missing' });

    expect(screen.getByTestId('mirror-page-missing')).toBeInTheDocument();
    expect(screen.queryByTestId('page')).toBeNull();
  });

  it('shows the failure as an alert, and draws no page', () => {
    renderPage('home', { status: 'error', message: 'Seite konnte nicht geladen werden: 500' });

    expect(screen.getByRole('alert')).toHaveTextContent('Seite konnte nicht geladen werden: 500');
    expect(screen.queryByTestId('page')).toBeNull();
  });

  it('draws nothing but the header and footer while the page loads', () => {
    const { container } = renderPage('home', { status: 'loading' });

    expect(Array.from(container.children).map((e) => e.getAttribute('data-testid'))).toEqual(['header', 'footer']);
  });

  it.each<[string, PageState, boolean]>([
    ['the page starts with a hero', ready('hero', 'cta'), true],
    ['the page starts with something else', ready('cta', 'hero'), false],
    ['an unknown section, which is not drawn, is before the hero', ready('nope', 'hero'), true],
    ['the page has no sections', ready(), false],
    ['there is no such page', { status: 'missing' }, false],
    ['the page is still loading: the header stays as it is', { status: 'loading' }, true],
  ])('tells the header whether it is over a hero: %s', (_name, state, overHero) => {
    renderPage('home', state);

    expect(screen.getByTestId('header')).toHaveAttribute('data-over-hero', String(overHero));
  });
});
