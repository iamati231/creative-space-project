import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Blog from './Blog';
import { renderEditing } from '../sections/editingTestUtils';
import type { SectionProps } from '../sections/types';

// The posts are not content of the section: the blog reads them through its own data hook (until the cutover: the context).
let mockPosts: { title: string }[] = [];
jest.mock('../context/ContentContext', () => ({ useContent: () => ({ blog: { posts: mockPosts } }) }));

const POSTS = [{ title: 'Eins' }, { title: 'Zwei' }];
const content = { sectionTitle: 'Neues', readMoreLabel: 'Lesen' };

type Variant = SectionProps<'blog'>['variant'];
// variant, how many of the two posts it draws with a link: the featured layout lists the second one by its title only
const VARIANTS: [Variant, number][] = [['default', 2], ['magazine', 2], ['featured', 1]];

const onChange = jest.fn();
const blog = (variant: Variant, blogContent: SectionProps<'blog'>['content'] = content) => (
  <MemoryRouter>
    <Blog variant={variant} content={blogContent} />
  </MemoryRouter>
);
const fieldNames = () => screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label'));

beforeEach(() => {
  onChange.mockClear();
  mockPosts = POSTS;
});

describe.each(VARIANTS)('blog/%s inline editing', (variant, links) => {
  it('adds nothing editable with editing off', () => {
    const { container } = render(blog(variant));
    expect(container.querySelector('[contenteditable], .pe-item-controls, .pe-item-add')).toBeNull();
  });

  it('reports a blur on the title as sectionTitle', () => {
    renderEditing(blog(variant), onChange);
    const field = screen.getByRole('textbox', { name: 'Abschnittstitel' });
    expect(field.textContent).toBe('Neues');
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('sectionTitle', 'Neu');
  });

  it('has the link text editable in every link, and reports a blur on one as readMoreLabel', () => {
    renderEditing(blog(variant), onChange);
    const fields = screen.getAllByRole('textbox', { name: 'Linktext' });
    expect(fields).toHaveLength(links);
    const field = fields[links - 1];
    expect(field.textContent).toBe('Lesen');
    field.textContent = 'Neu';
    fireEvent.blur(field);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('readMoreLabel', 'Neu');
  });

  it('offers the title and the link texts for empty content', () => {
    renderEditing(blog(variant, {}), onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel', ...Array(links).fill('Linktext')]);
  });

  it('offers the title only without posts, as the site draws no link then', () => {
    mockPosts = [];
    renderEditing(blog(variant, {}), onChange);
    expect(fieldNames()).toEqual(['Abschnittstitel']);
  });
});
