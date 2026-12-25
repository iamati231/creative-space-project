/**
 * `preview` is the editor's render of a page and runs next to the page it is embedded in, so it must write nothing global:
 * not into the storage, the cookie, the title, nor the attributes and style of the root element. The renderer and the
 * sections touch none of them; the providers that do (theme, settings, i18n, auth) are not mounted around a preview. The
 * second test is the control: the same watch does see a component that writes them all, so "nothing recorded" means something.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AOS from 'aos';
import { PageRenderer } from './PageRenderer';
import type { PageModel } from './types';
import { setTextAndBlur } from './editingTestUtils';
import { watchGlobals } from './watchGlobals';

jest.mock('aos', () => ({ init: jest.fn(), refresh: jest.fn() }));
jest.mock('../services/api', () => ({ __esModule: true, default: {}, submitContact: jest.fn() }));

const section = (id: string, type: string, variant: string, content: Record<string, unknown>) =>
  ({ id, type, variant, visible: true, anchor: id, content }) as any;

const PAGE: PageModel = {
  slug: 'home',
  title: 'Start',
  type: 'STANDARD',
  sections: [
    section('hero', 'hero', 'default', { title: 'Hallo', subtitle: 'Welt', buttons: { primary: { label: 'Los', href: '#contact' } } }),
    section('about', 'about', 'default', { paragraphs: ['Text'], stats: [{ value: '1', label: 'Eins' }], image: { src: '/a.jpg', alt: 'A' } }),
    section('services', 'services', 'default', { items: [{ title: 'Web', text: 'Seiten', icon: 'fas fa-globe' }] }),
    section('portfolio', 'portfolio', 'default', { slides: [{ title: 'A', bg: '/1.jpg' }, { title: 'B', bg: '/2.jpg' }] }),
    section('blog', 'blog', 'default', { sectionTitle: 'Blog', readMoreLabel: 'Mehr' }),
    section('contact', 'contact', 'default', { sectionTitle: 'Kontakt', info: {}, form: { submitLabel: 'Senden' } }),
    section('text', 'custom', 'text', { title: 'Text', text: 'Ein Text', button: { label: 'Los', href: '#hero' } }),
    section('cards', 'custom', 'cards', { title: 'Karten', cards: [{ title: 'Eins', text: 'a', image: '/c.jpg' }] }),
    section('post', 'blog-post', 'default', { title: 'Beitrag', content: 'Ein Text', date: '2026-01-01', author: 'A' }),
    section('gallery', 'gallery', 'lightbox', { sectionTitle: 'Galerie', images: [{ src: '/g.jpg', alt: 'G' }] }),
    section('words', 'rich-text', 'default', { sectionTitle: 'Text', content: 'Absatz' }),
    section('cta', 'cta', 'default', { heading: 'Los', button: { label: 'Start', href: '#contact' } }),
    section('timeline', 'timeline', 'default', { items: [{ date: '2026', title: 'Start', text: 'Los' }] }),
    section('voices', 'testimonials', 'grid', { items: [{ text: 'Gut', author: 'B' }] }),
    section('faq', 'faq', 'accordion', { items: [{ question: 'Warum?', answer: 'Darum.' }] }),
  ],
};

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('PageRenderer in preview mode', () => {
  it('writes nothing global while it renders a page of every section type and its effects and timers run', () => {
    const watch = watchGlobals();
    const { container } = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PageRenderer mode="preview" page={PAGE} /></MemoryRouter>);
    act(() => {
      jest.advanceTimersByTime(10_000); // the portfolio slider advances on a timer
    });

    expect(container.querySelectorAll('.page-preview section')).toHaveLength(PAGE.sections.length - 1 + 0); // post is an article
    expect(container.querySelector('.page-preview article')).not.toBeNull();
    expect(watch.done()).toEqual([]);
    expect(AOS.init).not.toHaveBeenCalled();
  });

  it('with inline editing: every section type has a field, only a real edit is reported, nothing global is written', () => {
    const onSectionsChange = jest.fn();
    const watch = watchGlobals();
    const { container } = render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <PageRenderer mode="preview" page={PAGE} editable onSectionsChange={onSectionsChange} />
      </MemoryRouter>,
    );
    act(() => {
      jest.advanceTimersByTime(10_000);
    });

    const withoutField = PAGE.sections.filter((s) => {
      const root = container.querySelector(s.type === 'blog-post' ? 'article' : `#${s.anchor}`);
      return !root?.querySelector('[data-editable]');
    });
    expect(withoutField.map((s) => s.type)).toEqual([]);

    container.querySelectorAll('[data-editable]').forEach((field) => fireEvent.blur(field));
    expect(onSectionsChange).not.toHaveBeenCalled();

    setTextAndBlur(container.querySelector('#faq dd [data-editable]') as HTMLElement, 'Deshalb.');
    expect(onSectionsChange.mock.calls).toEqual([['faq', 'items.0.answer', 'Deshalb.']]);
    expect(watch.done()).toEqual([]);
    expect(AOS.init).not.toHaveBeenCalled();
  });

  it('control: the same watch records a component that writes to every one of those places', () => {
    function Writer() {
      React.useEffect(() => {
        localStorage.setItem('k', 'v');
        document.cookie = 'a=b';
        document.title = 'x';
        document.documentElement.setAttribute('data-theme', 'dark');
        document.documentElement.style.setProperty('--c', 'red');
      }, []);
      return null;
    }
    const watch = watchGlobals();
    render(<Writer />);
    const recorded = watch.done();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('style');

    expect(recorded).toEqual(expect.arrayContaining(['storage.setItem', 'cookie', 'title', 'root.data-theme', 'root.style']));
  });
});
