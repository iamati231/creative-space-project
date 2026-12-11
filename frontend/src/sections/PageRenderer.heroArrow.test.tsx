/**
 * The arrow of the hero, through the renderer that draws a page (A2): the real hero and the real sections, nothing stubbed but the
 * settings. The arrow is a native link, so its `href` has to name an element that is on the page, and the one right below the hero:
 * what the page says about its sections (hidden, moved, switched off) decides which that is, not a fixed id.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { PageRenderer } from './PageRenderer';
import type { PageModel } from './types';

let mockFlags: Record<string, boolean>;
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({ getFeatureEnabled: (key: string, fallback: boolean) => (key in mockFlags ? mockFlags[key] : fallback) }),
}));
jest.mock('aos', () => ({ init: jest.fn(), refresh: jest.fn() }));

const hero = (variant: string, extra: Record<string, unknown> = {}) =>
  ({ id: 'hero', type: 'hero', variant, visible: true, anchor: 'hero', content: { title: 'Titel', subtitle: 'Untertitel' }, ...extra }) as any;
const custom = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, type: 'custom', variant: 'text', visible: true, anchor: id, content: { title: id, text: 'Text' }, ...extra }) as any;
const pageOf = (...sections: any[]): PageModel => ({ slug: 'home', title: '', type: 'STANDARD', sections });
const arrow = () => screen.getByRole('link', { name: 'Zum nächsten Abschnitt' });

beforeEach(() => {
  mockFlags = {};
});

describe.each(['default', 'editorial'])('the arrow of the %s hero', (variant) => {
  it('is a link to the section right below the hero, and that section is on the page', () => {
    render(<PageRenderer mode="live" page={pageOf(hero(variant), custom('leistungen'), custom('kontakt'))} />);
    expect(arrow()).toHaveAttribute('href', '#leistungen');
    const target = document.getElementById('leistungen')!;
    expect(target).not.toBeNull();
    expect(arrow().compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('follows the page: the section after the hero is the next one that is drawn', () => {
    render(<PageRenderer mode="live" page={pageOf(hero(variant), custom('versteckt', { visible: false }), custom('kontakt'))} />);
    expect(arrow()).toHaveAttribute('href', '#kontakt');
    expect(document.getElementById('versteckt')).toBeNull();
    expect(document.getElementById('kontakt')).not.toBeNull();
  });

  it('does not link to #about on a page that has no About section: that id is only the fallback of a hero that stands alone', () => {
    render(<PageRenderer mode="live" page={pageOf(hero(variant), custom('leistungen'))} />);
    expect(document.getElementById('about')).toBeNull();
    expect(arrow()).not.toHaveAttribute('href', '#about');
  });

  it('still links to #about on a page where the About section follows the hero, as the default site does', () => {
    render(<PageRenderer mode="live" page={pageOf(hero(variant), custom('about'), custom('contact'))} />);
    expect(arrow()).toHaveAttribute('href', '#about');
    expect(document.getElementById('about')).not.toBeNull();
  });
});
