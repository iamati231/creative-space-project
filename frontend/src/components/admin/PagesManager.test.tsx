import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PagesManager from './PagesManager';
import api from '../../services/api';

jest.mock('../../services/api');
jest.mock('./AdminLayout', () => ({ children }: any) => <div>{children}</div>);
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));

// The shape of `GET /api/admin/pages` (PageSummary); noon, so the date is the same in every time zone.
const row = (id: number, state: string, fields: object) => ({
  id, state, version: 1, activeSlug: null, activeHome: false, draftSlug: null, draftTitle: null, publishedTitle: null,
  publishedAt: null, updatedAt: '2026-12-25T12:00:00.083515', title: null, slug: null, ...fields,
});

test('every row shows title, slug and date, whatever the state of the page', async () => {
  (api.pagesList as jest.Mock).mockResolvedValue({
    data: [
      row(1, 'DRAFT', { title: 'Nur Entwurf', slug: 'entwurf', draftTitle: 'Nur Entwurf', draftSlug: 'entwurf' }),
      row(2, 'PUBLISHED', { title: 'Online', slug: 'online', activeSlug: 'online', publishedTitle: 'Online' }),
      row(3, 'PUBLISHED_WITH_DRAFT', {
        title: 'Live-Titel', slug: 'live', activeSlug: 'live', publishedTitle: 'Live-Titel',
        draftTitle: 'Neuer Titel', draftSlug: 'neu',
      }),
      row(4, 'UNPUBLISHED', { title: 'Zurückgezogen', slug: 'zurueck' }),
      // Its only draft was discarded: no revision is left to name it.
      row(5, 'UNPUBLISHED', {}),
    ],
  });
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <PagesManager />
    </MemoryRouter>,
  );

  await screen.findByText('Nur Entwurf');
  const shown = screen.getAllByRole('row').slice(1).map((tr) => {
    const [title, slug, , date] = within(tr).getAllByRole('cell').map((td) => td.textContent);
    return [title, slug, date?.split(',')[0]];
  });

  expect(shown).toEqual([
    ['Nur Entwurf', '/entwurf', '25.12.2026'],
    ['Online', '/online', '25.12.2026'],
    ['Live-Titel', '/live', '25.12.2026'],
    ['Zurückgezogen', '/zurueck', '25.12.2026'],
    ['(ohne Titel)', '—', '25.12.2026'],
  ]);
});
