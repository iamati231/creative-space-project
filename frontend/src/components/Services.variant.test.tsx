/**
 * DOM order = visual order for the split variant: items alternate icon|text, text|icon in the DOM,
 * with no CSS `order` property doing the swap. Screen readers follow DOM order, so this must be correct.
 */
import React from 'react';
import { render, within } from '@testing-library/react';
import Services from './Services';

const ITEMS = [
  { icon: 'fas fa-globe', title: 'Webdesign', text: 'Wir bauen Seiten' },
  { icon: 'fas fa-code', title: 'Entwicklung', text: 'Wir bauen Software' },
  { icon: 'fas fa-paint-brush', title: 'Design', text: 'Wir gestalten' },
];

describe('Services split variant — DOM order', () => {
  it('even items (0, 2): text first, icon second in the DOM', () => {
    const { container } = render(
      <Services content={{ sectionTitle: 'T', items: ITEMS }} variant="split" />
    );
    const items = container.querySelectorAll('.services-split__item');

    [0, 2].forEach((i) => {
      const children = Array.from(items[i].children);
      expect(children[0]).toHaveClass('services-split__text');
      expect(children[1]).toHaveClass('services-split__icon');
    });
  });

  it('odd items (1): icon first, text second in the DOM', () => {
    const { container } = render(
      <Services content={{ sectionTitle: 'T', items: ITEMS }} variant="split" />
    );
    const items = container.querySelectorAll('.services-split__item');
    const children = Array.from(items[1].children);
    expect(children[0]).toHaveClass('services-split__icon');
    expect(children[1]).toHaveClass('services-split__text');
  });
});
