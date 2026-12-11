import React from 'react';
import { render } from '@testing-library/react';
import { PageRenderer } from './PageRenderer';
import type { PageModel } from './types';

let mockFlags: Record<string, boolean>;
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({ getFeatureEnabled: (key: string, fallback: boolean) => (key in mockFlags ? mockFlags[key] : fallback) }),
}));
// The sections are stubs: this is about the page around them (the markup of each is sections.snapshot.test.tsx's).
jest.mock('./SectionRenderer', () => {
  const React = require('react');
  return {
    SectionRenderer: (props: any) => {
      if (props.content?.explode) throw new Error('boom');
      return React.createElement('section', {
        id: props.anchor,
        'data-type': props.type,
        'data-loading': String(props.loading),
        'data-next-anchor': props.nextAnchor,
      });
    },
  };
});

const section = (type: string, extra: Record<string, unknown> = {}) =>
  ({ id: type, type, variant: 'default', visible: true, anchor: type, content: {}, ...extra }) as any;
const pageOf = (...sections: any[]): PageModel => ({ slug: 'home', title: '', type: 'STANDARD', sections });
const parityOf = (container: HTMLElement) => Array.from(container.querySelectorAll('[data-section-parity]')).map((e) => [e.querySelector('section')!.id, e.getAttribute('data-section-parity')]);

beforeEach(() => {
  mockFlags = {};
});

describe('PageRenderer', () => {
  it('draws the visible sections in the order of the page, each with its anchor', () => {
    const { container } = render(
      <PageRenderer mode="live" page={pageOf(section('about'), section('hero'), section('services', { visible: false }), section('contact'))} />,
    );
    expect(Array.from(container.querySelectorAll('section')).map((s) => s.id)).toEqual(['about', 'hero', 'contact']);
  });

  it('alternates the background: the hero has no wrapper and does not count', () => {
    const { container } = render(
      <PageRenderer mode="live" page={pageOf(section('about'), section('hero'), section('services'), section('contact'))} />,
    );
    expect(parityOf(container)).toEqual([['about', 'even'], ['services', 'odd'], ['contact', 'even']]);
    expect(container.querySelector('#hero')!.parentElement).toBe(container);
  });

  it('hands the loading state to the sections', () => {
    const { container } = render(<PageRenderer mode="live" loading page={pageOf(section('services'))} />);
    expect(container.querySelector('#services')).toHaveAttribute('data-loading', 'true');
  });

  // The arrow of a hero links to the section below it: the renderer is the one that knows which that is (the page can hide, move or
  // switch off any section), and a link to an id that is not on the page goes nowhere.
  describe('the section that follows', () => {
    let error: jest.SpyInstance;
    beforeEach(() => {
      error = jest.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => error.mockRestore());
    const nextOf = (container: HTMLElement) =>
      Object.fromEntries(Array.from(container.querySelectorAll('section')).map((element) => [element.id, element.getAttribute('data-next-anchor')]));

    it('is handed to each section as the anchor of the next one on the page, and the last has none', () => {
      const { container } = render(<PageRenderer mode="live" page={pageOf(section('hero'), section('about'), section('services'))} />);
      expect(nextOf(container)).toEqual({ hero: 'about', about: 'services', services: null });
    });

    it('is the one that is drawn: a hidden section, one of an unknown type and one that is switched off on the site are not it', () => {
      mockFlags = { 'feature.portfolio.enabled': false };
      const { container } = render(
        <PageRenderer
          mode="live"
          page={pageOf(section('hero'), section('about', { visible: false }), section('carousel', { id: 'c1' }), section('portfolio'), section('blog'))}
        />,
      );
      expect(nextOf(container)).toEqual({ hero: 'blog', blog: null });
    });

    it('is the section of a switched-off feature in the preview, which shows it', () => {
      mockFlags = { 'feature.portfolio.enabled': false };
      const { container } = render(<PageRenderer mode="preview" page={pageOf(section('hero'), section('portfolio'), section('blog'))} />);
      expect(nextOf(container)).toEqual({ hero: 'portfolio', portfolio: 'blog', blog: null });
    });

    it('is the anchor of the section, not its id or its type', () => {
      const { container } = render(
        <PageRenderer mode="live" page={pageOf(section('hero'), section('services', { id: 'a1b2', anchor: 'unsere-leistungen' }))} />,
      );
      expect(container.querySelector('#hero')).toHaveAttribute('data-next-anchor', 'unsere-leistungen');
    });
  });

  describe('live', () => {
    it('renders nothing for a section whose feature flag is off, but the section keeps its place in the alternation', () => {
      mockFlags = { 'feature.portfolio.enabled': false };
      const { container } = render(
        <PageRenderer mode="live" page={pageOf(section('about'), section('services'), section('portfolio'), section('blog'), section('contact'))} />,
      );
      expect(container.querySelector('#portfolio')).toBeNull();
      expect(parityOf(container)).toEqual([['about', 'even'], ['services', 'odd'], ['blog', 'odd'], ['contact', 'even']]);
    });

    it('draws no wrapper of its own', () => {
      const { container } = render(<PageRenderer mode="live" page={pageOf(section('hero'))} />);
      expect(container.firstElementChild!.id).toBe('hero');
    });
  });

  describe('preview', () => {
    it('shows a section whatever the feature flags of the site say', () => {
      mockFlags = { 'feature.portfolio.enabled': false, 'feature.blog.enabled': false };
      const { container } = render(<PageRenderer mode="preview" page={pageOf(section('portfolio'), section('blog'))} />);
      expect(Array.from(container.querySelectorAll('section')).map((s) => s.id)).toEqual(['portfolio', 'blog']);
    });

    it('draws its sections inside a root of its own, the one the AOS override is scoped to', () => {
      const { container } = render(<PageRenderer mode="preview" page={pageOf(section('hero'), section('about'))} />);
      expect(container.firstElementChild).toHaveClass('page-preview');
      expect(container.querySelectorAll('.page-preview section')).toHaveLength(2);
    });
  });

  describe('a section that cannot be drawn', () => {
    let error: jest.SpyInstance;
    beforeEach(() => {
      error = jest.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => error.mockRestore());

    it('of an unknown type is skipped and logged, and takes no place in the alternation', () => {
      const { container } = render(
        <PageRenderer mode="live" page={pageOf(section('about'), section('carousel', { id: 'c1' }), section('services'))} />,
      );
      expect(Array.from(container.querySelectorAll('section')).map((s) => s.id)).toEqual(['about', 'services']);
      expect(parityOf(container)).toEqual([['about', 'even'], ['services', 'odd']]);
      expect(error).toHaveBeenCalledWith(expect.stringContaining('unknown type "carousel"'));
    });

    // Stored data names the type, and every object inherits names of its own (`constructor`, `toString`, `__proto__`, ...).
    it.each(Object.getOwnPropertyNames(Object.prototype))(
      'of the type "%s", which every object inherits, is as unknown as any other: skipped and logged, and takes no place',
      (type) => {
        const { container } = render(
          <PageRenderer mode="live" page={pageOf(section('about'), section(type, { id: 'x1', anchor: 'x1' }), section('services'))} />,
        );
        expect(Array.from(container.querySelectorAll('section')).map((s) => s.id)).toEqual(['about', 'services']);
        expect(parityOf(container)).toEqual([['about', 'even'], ['services', 'odd']]);
        expect(error).toHaveBeenCalledWith(expect.stringContaining(`unknown type "${type}"`));
      },
    );

    it('that throws is skipped and logged, and the rest of the page is still there', () => {
      const { container } = render(
        <PageRenderer mode="live" page={pageOf(section('about'), section('services', { content: { explode: true } }), section('contact'))} />,
      );
      expect(Array.from(container.querySelectorAll('section')).map((s) => s.id)).toEqual(['about', 'contact']);
      expect(error).toHaveBeenCalledWith(expect.stringContaining('section "services" (services) failed to render'), expect.any(Error));
    });

    it('that threw is tried again when its content changes (the editor fixed it)', () => {
      const broken = pageOf(section('services', { content: { explode: true } }));
      const { container, rerender } = render(<PageRenderer mode="preview" page={broken} />);
      expect(container.querySelector('#services')).toBeNull();

      rerender(<PageRenderer mode="preview" page={pageOf(section('services', { content: { title: 'fixed' } }))} />);
      expect(container.querySelector('#services')).not.toBeNull();
    });
  });
});
