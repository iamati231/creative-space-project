import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import MirrorPage from './MirrorPage';
import { usePage, type PageState } from '../sections/usePage';

jest.mock('../sections/usePage', () => ({ usePage: jest.fn() }));
jest.mock('./Header', () => ({ __esModule: true, default: () => <header data-testid="header" /> }));
jest.mock('./Footer', () => ({ __esModule: true, default: () => <footer data-testid="footer" /> }));
jest.mock('../sections/PageRenderer', () => ({
  PageRenderer: ({ page, mode }: any) => <div data-testid="page" data-mode={mode} data-slug={page.slug} />,
}));

const mockUsePage = usePage as jest.Mock;
const PAGE = { slug: 'home', title: 'Start', type: 'STANDARD', sections: [] };

function renderAt(path: string, state: PageState) {
  mockUsePage.mockReturnValue(state);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/_pages/:slug" element={<MirrorPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('MirrorPage', () => {
  it('draws the page of the slug in the address as the site draws its pages, between header and footer', () => {
    const { container } = renderAt('/_pages/kontakt', { status: 'ready', page: { ...PAGE, slug: 'kontakt' } as any });

    expect(mockUsePage).toHaveBeenCalledWith('kontakt');
    expect(screen.getByTestId('page')).toHaveAttribute('data-mode', 'live');
    expect(screen.getByTestId('page')).toHaveAttribute('data-slug', 'kontakt');
    expect(Array.from(container.children).map((e) => e.getAttribute('data-testid'))).toEqual(['header', 'page', 'footer']);
  });

  it('says so when the page does not exist, and draws no page', () => {
    renderAt('/_pages/entwurf', { status: 'missing' });

    expect(screen.getByTestId('mirror-page-missing')).toBeInTheDocument();
    expect(screen.queryByTestId('page')).toBeNull();
  });

  it('shows the failure as an alert, and draws no page', () => {
    renderAt('/_pages/home', { status: 'error', message: 'Seite konnte nicht geladen werden: 500' });

    expect(screen.getByRole('alert')).toHaveTextContent('Seite konnte nicht geladen werden: 500');
    expect(screen.queryByTestId('page')).toBeNull();
  });

  it('draws nothing but the header and footer while the page loads', () => {
    const { container } = renderAt('/_pages/home', { status: 'loading' });

    expect(Array.from(container.children).map((e) => e.getAttribute('data-testid'))).toEqual(['header', 'footer']);
  });
});
