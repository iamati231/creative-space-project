/**
 * The editable preview is the editor's: every section reports its edits under its own id, and a link or a form in a section
 * leads nowhere. The site and a plain preview get none of that. No section uses `Editable` yet, so a probe stands in for them.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { PageRenderer } from './PageRenderer';
import type { PageModel } from './types';

const mockLinkClick = jest.fn();
const mockSubmit = jest.fn();
jest.mock('./SectionRenderer', () => {
  const React = require('react');
  const { Editable } = require('./Editable');
  const h = React.createElement;
  // The link tells whether the click was already prevented when it got there, which is what a router `Link` asks before it
  // navigates. Then it prevents it itself: jsdom cannot navigate.
  const onClick = (event: any) => {
    mockLinkClick(event.defaultPrevented);
    event.preventDefault();
  };
  return {
    SectionRenderer: (props: any) =>
      h(
        'section',
        null,
        h(Editable, { path: 'title' }, props.content.title),
        h('a', { href: '/elsewhere', onClick }, h('b', null, 'Weiter')),
        h('form', { onSubmit: mockSubmit }),
      ),
  };
});

const section = (id: string, type: string, title: string) =>
  ({ id, type, variant: 'default', visible: true, anchor: `anchor-${id}`, content: { title } }) as any;
const PAGE: PageModel = { slug: 'home', title: 'Start', type: 'STANDARD', sections: [section('s1', 'hero', 'Hallo'), section('s2', 'about', 'Welt')] };

/** The same watch as PageRenderer.preview.test.tsx, where its control test is. */
function watchGlobals() {
  const writes: string[] = [];
  const spies = [
    ...(['setItem', 'removeItem', 'clear'] as const).map((method) =>
      jest.spyOn(Storage.prototype, method).mockImplementation(() => {
        writes.push(`storage.${method}`);
      }),
    ),
    jest.spyOn(document, 'cookie', 'set').mockImplementation(() => {
      writes.push('cookie');
    }),
    jest.spyOn(document, 'title', 'set').mockImplementation(() => {
      writes.push('title');
    }),
  ];
  const observer = new MutationObserver(() => {});
  observer.observe(document.documentElement, { attributes: true });
  return {
    done: () => {
      const attributes = observer.takeRecords().map((record) => `root.${record.attributeName}`);
      observer.disconnect();
      spies.forEach((spy) => spy.mockRestore());
      return [...writes, ...attributes];
    },
  };
}

const renderEditable = (onSectionsChange = jest.fn()) =>
  render(<PageRenderer mode="preview" editable page={PAGE} onSectionsChange={onSectionsChange} />);

describe('PageRenderer, editable preview', () => {
  it('reports an edit under the id of the section it was made in', () => {
    const onSectionsChange = jest.fn();
    renderEditable(onSectionsChange);
    const [hero, about] = screen.getAllByRole('textbox');

    hero.textContent = 'Servus';
    fireEvent.blur(hero);
    expect(onSectionsChange.mock.calls).toEqual([['s1', 'title', 'Servus']]);

    about.textContent = 'Erde';
    fireEvent.blur(about);
    expect(onSectionsChange).toHaveBeenLastCalledWith('s2', 'title', 'Erde');
  });

  it('has a click inside a link prevented before the link itself hears of it', () => {
    renderEditable();
    fireEvent.click(screen.getAllByText('Weiter')[0]);
    expect(mockLinkClick).toHaveBeenCalledWith(true);
  });

  it('does not submit a form, and the section does not hear of it', () => {
    const { container } = renderEditable();
    expect(fireEvent.submit(container.querySelector('form')!)).toBe(false);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ['the site, even when editable is passed', { mode: 'live', editable: true }],
    ['a preview that is not editable', { mode: 'preview' }],
  ] as const)('adds nothing to %s', (_, props) => {
    const { container } = render(<PageRenderer {...props} page={PAGE} />);
    expect(container.querySelectorAll('section')).toHaveLength(2);
    expect(container.querySelectorAll('[contenteditable]')).toHaveLength(0);

    fireEvent.click(screen.getAllByText('Weiter')[0]);
    expect(mockLinkClick).toHaveBeenCalledWith(false);
    expect(fireEvent.submit(container.querySelector('form')!)).toBe(true);
    expect(mockSubmit).toHaveBeenCalled();
  });

  it('writes nothing global while a text is edited, a link clicked and a form sent', () => {
    const watch = watchGlobals();
    const { container } = renderEditable();
    const field = screen.getAllByRole('textbox')[0];
    field.textContent = 'Servus';
    fireEvent.blur(field);
    fireEvent.click(screen.getAllByText('Weiter')[0]);
    fireEvent.submit(container.querySelector('form')!);
    expect(watch.done()).toEqual([]);
  });
});
