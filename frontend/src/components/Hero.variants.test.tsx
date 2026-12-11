/**
 * The four layouts of the hero (#35): default (centered, as it always was), split, editorial and bento. What a layout draws is
 * pinned here at the DOM; its colours and its behaviour in every theme are pinned by Hero.css.test.js and hero-variants.spec.ts.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import Hero from './Hero';
import { uiResources } from '../i18nUi';

jest.mock('aos', () => ({ init: jest.fn(), refresh: jest.fn() }));

type Variant = 'default' | 'split' | 'editorial' | 'bento';
const WITH_IMAGE: Variant[] = ['split', 'editorial', 'bento'];
const ALL: Variant[] = ['default', ...WITH_IMAGE];

const content = {
  title: 'Hallo Welt',
  subtitle: 'Wir bauen Webseiten',
  buttons: { primary: { label: 'Kontakt', href: '#contact' }, secondary: { label: 'Arbeiten', href: '#portfolio' } },
  image: { src: '/uploads/hero.jpg', alt: 'Ein Schreibtisch' },
};

const draw = (variant: Variant, overrides: Record<string, unknown> = {}, anchor?: string) =>
  render(<Hero variant={variant} content={{ ...content, ...overrides } as any} anchor={anchor} />);

/** The elements in document order, by the part of the hero they are. */
const orderOf = (container: HTMLElement) => {
  const inside = within(container);
  const parts: [string, Element | null][] = [
    ['title', container.querySelector('h1')],
    ['subtitle', inside.queryByText(content.subtitle)],
    ['primary', inside.queryByText('Kontakt')],
    ['secondary', inside.queryByText('Arbeiten')],
    ['image', container.querySelector('img')],
  ];
  const found = parts.filter((part): part is [string, Element] => part[1] !== null);
  return found
    .sort(([, a], [, b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map(([name]) => name);
};

describe.each(ALL)('hero/%s', (variant) => {
  it('draws the title once as the heading, the subtitle and both buttons with their targets', () => {
    draw(variant);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hallo Welt');
    expect(screen.getByText('Wir bauen Webseiten')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Kontakt/ })).toHaveAttribute('href', '#contact');
    expect(screen.getByRole('link', { name: /Arbeiten/ })).toHaveAttribute('href', '#portfolio');
  });

  it('is the element the navigation links to: the anchor is its id, "hero" without one', () => {
    expect(draw(variant, {}, 'mein-anker').container.querySelector('section')).toHaveAttribute('id', 'mein-anker');
    expect(draw(variant).container.querySelector('section')).toHaveAttribute('id', 'hero');
  });

  it('draws what it can from nothing: no content at all is no crash', () => {
    expect(() => render(<Hero variant={variant} content={{}} />)).not.toThrow();
  });
});

describe('hero/default (the layout every hero had before the variants)', () => {
  it('draws no picture, with or without one in the content: the layout is text only', () => {
    expect(draw('default').container.querySelector('img')).toBeNull();
  });

  it('is the same markup with a picture in the content as without it', () => {
    const withImage = draw('default').container.innerHTML;
    const { image, ...withoutImage } = content;
    expect(draw('default', { image: undefined }).container.innerHTML).toBe(withImage);
    expect(withoutImage).not.toHaveProperty('image');
  });
});

describe.each(WITH_IMAGE)('hero/%s: the picture', (variant) => {
  it('is a real image, eager and with high fetch priority, never lazy: it is what the visitor waits for', () => {
    const image = draw(variant).container.querySelector('img')!;
    expect(image).toHaveAttribute('src', '/uploads/hero.jpg');
    expect(image).toHaveAttribute('loading', 'eager');
    expect(image).toHaveAttribute('fetchpriority', 'high');
    expect(image).not.toHaveAttribute('loading', 'lazy');
  });

  it('has the stored alt text; without one the title, never none', () => {
    expect(draw(variant).container.querySelector('img')).toHaveAttribute('alt', 'Ein Schreibtisch');
    expect(draw(variant, { image: { src: '/uploads/hero.jpg' } }).container.querySelector('img')).toHaveAttribute('alt', 'Hallo Welt');
    expect(draw(variant, { image: { src: '/uploads/hero.jpg', alt: '' } }).container.querySelector('img')).toHaveAttribute('alt', 'Hallo Welt');
  });

  it('reserves its space before it has loaded (no layout shift)', () => {
    const image = draw(variant).container.querySelector('img')!;
    expect(image.style.aspectRatio || image.getAttribute('width')).toBeTruthy();
  });

  it.each(['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', ' javascript:alert(1)', 'vbscript:msgbox(1)'])(
    'draws no source for the unsafe value %j',
    (src) => {
      const image = draw(variant, { image: { src, alt: 'x' } }).container.querySelector('img');
      expect(image?.getAttribute('src') ?? null).toBeNull();
    },
  );

  it('is drawn once, and not at all without a source', () => {
    expect(draw(variant).container.querySelectorAll('img')).toHaveLength(1);
    expect(draw(variant, { image: undefined }).container.querySelector('img')).toBeNull();
    expect(draw(variant, { image: {} }).container.querySelector('img')).toBeNull();
  });
});

describe.each(['split', 'bento'] as Variant[])('hero/%s without a picture', (variant) => {
  it('is the text alone: still the heading, the subtitle and both buttons', () => {
    const { container } = draw(variant, { image: undefined });
    expect(container.querySelector('img')).toBeNull();
    expect(orderOf(container)).toEqual(['title', 'subtitle', 'primary', 'secondary']);
  });
});

describe('hero/editorial without a picture', () => {
  it('keeps the text and says that there is no picture to put it on, so that the layout can use a plain background', () => {
    const { container } = draw('editorial', { image: undefined });
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('section')).toHaveClass('hero-editorial--plain');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hallo Welt');
  });

  it('does not say so when it has one', () => {
    expect(draw('editorial').container.querySelector('section')).not.toHaveClass('hero-editorial--plain');
  });
});

describe('hero/split: the side of the picture', () => {
  it('is the right by default: the text comes first in the reading order, then the picture', () => {
    expect(orderOf(draw('split').container)).toEqual(['title', 'subtitle', 'primary', 'secondary', 'image']);
    expect(orderOf(draw('split', { imagePosition: 'right' }).container)).toEqual(['title', 'subtitle', 'primary', 'secondary', 'image']);
  });

  it('is the left when the content says so, and then the picture comes first in the reading order, too (no CSS reordering)', () => {
    expect(orderOf(draw('split', { imagePosition: 'left' }).container)).toEqual(['image', 'title', 'subtitle', 'primary', 'secondary']);
  });

  it('is the right for a value it does not know: stored data is never a reason to draw nothing', () => {
    expect(orderOf(draw('split', { imagePosition: 'center' }).container)).toEqual(['title', 'subtitle', 'primary', 'secondary', 'image']);
  });
});

describe('hero/bento: the reading order is the order on the page', () => {
  it('is the heading over the full width, then the text and the buttons, then the picture', () => {
    expect(orderOf(draw('bento').container)).toEqual(['title', 'subtitle', 'primary', 'secondary', 'image']);
  });

  it('puts the heading outside the grid and the text and the picture into the two tiles of the grid', () => {
    const { container } = draw('bento');
    const grid = container.querySelector('.hero-bento__grid')!;
    expect(grid.contains(container.querySelector('h1'))).toBe(false);
    expect(grid.children).toHaveLength(2);
    expect(grid.children[0]).toContainElement(screen.getByText('Wir bauen Webseiten'));
    expect(grid.children[1]).toContainElement(container.querySelector('img'));
  });
});

describe('the arrow that scrolls to the next section', () => {
  it.each(['default', 'editorial'] as Variant[])('is there in %s, which fills the screen', (variant) => {
    expect(draw(variant).container.querySelector('a.scroll-down')).not.toBeNull();
  });

  it.each(['split', 'bento'] as Variant[])('is not in %s, which is as high as its content', (variant) => {
    expect(draw(variant).container.querySelector('a.scroll-down')).toBeNull();
  });

  // The arrow is an icon and nothing else: without a name of its own a screen reader says "link" and nothing more (axe: link-name, serious;
  // it was so on dev, too, and the axe scans of the other specs never included the hero).
  it.each(['default', 'editorial'] as Variant[])('has a name of its own in %s, for a screen reader (the arrow is only an icon)', (variant) => {
    draw(variant);
    expect(screen.getByRole('link', { name: 'Zum nächsten Abschnitt' })).toHaveAttribute('href', '#about');
  });
});

// A2: the arrow is a link like any other. A handler of its own that cancelled the click and scrolled by script moved the view and left the
// reading position of a screen reader at the arrow (NVDA); the browser's own navigation to a fragment moves both, follows the scroll behaviour
// of the stylesheet (smooth, or none for reduced motion, base.css) and leaves the address with the fragment of the section that was reached.
describe.each(['default', 'editorial'] as Variant[])('hero/%s: the arrow is a native link to the next section', (variant) => {
  const original = Element.prototype.scrollIntoView;
  let scrollIntoView: jest.Mock;
  beforeEach(() => {
    scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView; // jsdom has none: a script that scrolls the page would call it
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = original;
  });

  const drawNextTo = (nextAnchor?: string) =>
    render(
      <>
        <Hero variant={variant} content={content as any} nextAnchor={nextAnchor} />
        <section id="about" />
        <section id="leistungen" />
      </>,
    );
  const arrow = () => screen.getByRole('link', { name: 'Zum nächsten Abschnitt' });

  it('does not cancel the click: the browser follows the link', () => {
    drawNextTo();
    // fireEvent returns false when a handler of the click called preventDefault.
    expect(fireEvent.click(arrow())).toBe(true);
  });

  it('does not scroll by script: that is the browser\'s job, once the link is followed', () => {
    drawNextTo();
    fireEvent.click(arrow());
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('links to the section that follows it on the page, when the page says which that is', () => {
    drawNextTo('leistungen');
    expect(arrow()).toHaveAttribute('href', '#leistungen');
  });

  it.each([undefined, ''])('links to #about when the page names no section (%j): the arrow of the site it has always been', (nextAnchor) => {
    drawNextTo(nextAnchor);
    expect(arrow()).toHaveAttribute('href', '#about');
  });

  // The anchor is stored, editable data like every other URL on the page: it goes through safeHref, so a value that safeUrl refuses (here a
  // control character, which a browser drops from a URL) gives an arrow without a target, never a link made of it.
  it('has no target at all for an anchor that safeUrl refuses', () => {
    const { container } = drawNextTo(`leistungen${String.fromCharCode(1)}`);
    expect(container.querySelector('a.scroll-down')).not.toHaveAttribute('href'); // an anchor without href is no link: getByRole would not find it
  });
});

describe('the name of the arrow is in the language of the page (German and English)', () => {
  const inLanguage = async (lng: 'de' | 'en') => {
    const instance = i18next.createInstance();
    await instance.use(initReactI18next).init({
      lng,
      fallbackLng: 'de',
      supportedLngs: ['de', 'en'],
      resources: uiResources,
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
    return instance;
  };
  const inside = (instance: Awaited<ReturnType<typeof inLanguage>>, variant: Variant) =>
    render(
      <I18nextProvider i18n={instance}>
        <Hero variant={variant} content={content as any} />
      </I18nextProvider>,
    );

  it.each([
    ['de', 'default', 'Zum nächsten Abschnitt'],
    ['de', 'editorial', 'Zum nächsten Abschnitt'],
    ['en', 'default', 'Go to next section'],
    ['en', 'editorial', 'Go to next section'],
  ] as const)('%s, %s: the link has the accessible name "%s" and still scrolls to the next section', async (lng, variant, name) => {
    inside(await inLanguage(lng), variant);
    const arrow = screen.getByRole('link', { name });
    expect(arrow).toHaveAccessibleName(name);
    expect(arrow).toHaveAttribute('href', '#about');
  });

  it('follows the language when the visitor switches it, without a new page', async () => {
    const instance = await inLanguage('de');
    inside(instance, 'default');
    expect(screen.getByRole('link', { name: 'Zum nächsten Abschnitt' })).toBeInTheDocument();

    await act(async () => {
      await instance.changeLanguage('en');
    });
    expect(screen.getByRole('link', { name: 'Go to next section' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Zum nächsten Abschnitt' })).toBeNull();
  });
});

describe('the buttons', () => {
  // safeHref drops an unsafe target altogether: an anchor without href is no link, so the buttons are found by their text.
  it.each(ALL)('of %s have no target that runs script', (variant) => {
    draw(variant, { buttons: { primary: { label: 'Alpha', href: 'javascript:alert(1)' }, secondary: { label: 'Beta', href: 'data:text/html,x' } } });
    expect(screen.getByText('Alpha').closest('a')).not.toHaveAttribute('href');
    expect(screen.getByText('Beta').closest('a')).not.toHaveAttribute('href');
  });

  it.each(ALL)('of %s keep a safe target', (variant) => {
    draw(variant);
    expect(screen.getByText('Kontakt').closest('a')).toHaveAttribute('href', '#contact');
  });

  // One component draws them for all four layouts (HeroActions): so they are the same buttons in every one, and what the CSS says
  // about them (one size, one arrangement) holds for each.
  it('are the same markup in every layout', () => {
    const markup = ALL.map((variant) => draw(variant).container.querySelector('.hero-buttons')?.outerHTML);
    expect(markup[0]).toContain('btn btn-primary');
    expect(new Set(markup).size).toBe(1);
  });

  it.each(ALL)('of %s are drawn from the content: a button without a label is not there, and without any there is no group', (variant) => {
    const { container, rerender } = draw(variant, { buttons: { primary: { label: 'Alpha', href: '#a' } } });
    expect(container.querySelectorAll('.hero-buttons > a')).toHaveLength(1);
    expect(container.querySelector('.btn-secondary')).toBeNull();
    rerender(<Hero variant={variant} content={{ ...content, buttons: undefined } as any} />);
    expect(container.querySelector('.hero-buttons')).toBeNull();
  });
});
