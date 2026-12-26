/**
 * The page's sections are edited in place (#47): PageEditor draws them in the editable preview of PageRenderer and saves what it
 * holds, so what is typed into a field of the preview is what a draft save sends.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import PageEditor from './PageEditor';
import api from '../../services/api';
import { pressToDrag, setTextAndBlur, stackSectionRects } from '../../sections/editingTestUtils';
import { definitionOf } from '../../sections/registry';

let mockId = '7';
jest.mock('../../services/api');
jest.mock('./AdminLayout', () => ({ children }: any) => <div>{children}</div>);
jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));
jest.mock('react-router-dom', () => ({
  useParams: () => ({ id: mockId }),
  useNavigate: () => jest.fn(),
  unstable_usePrompt: () => {},
}));
// The site's header and footer need providers that this test lacks: a stand-in tells whether the editor drew them.
jest.mock('../Header', () => () => <header />);
jest.mock('../Footer', () => () => <footer />);

const section = (id: string, type: string, variant: string, content: Record<string, unknown>) =>
  ({ id, type, variant, visible: true, anchor: id, content });
const HERO = section('s1', 'hero', 'default', { title: 'Hallo' });
const ABOUT = section('s2', 'about', 'default', { heading: 'Über uns' });

const page = (content: unknown[], type = 'STANDARD') => ({
  id: 7,
  state: 'DRAFT',
  version: 1,
  draftRevisionId: 1,
  publishedRevisionId: null,
  draft: {
    id: 1, pageId: 7, slug: 'kontakt', title: 'Kontakt', home: false, type,
    navVisible: true, navOrder: 0, createdAt: '2026-01-01T00:00:00Z', seo: null, content, translationsSnapshot: null,
  },
  published: null,
});

beforeEach(() => {
  mockId = '7';
  (api.pageRevisions as jest.Mock).mockResolvedValue({ data: [] });
  (api.pageSaveDraft as jest.Mock).mockResolvedValue({ data: page([HERO]) });
});

const load = (content: unknown[]) => {
  (api.pageGet as jest.Mock).mockResolvedValue({ data: page(content) });
  render(<PageEditor />);
};

// The metadata card has inputs called "Titel", too: the fields of the sections are those in the "Inhalt" card.
const preview = () => within(screen.getByRole('heading', { name: 'Inhalt' }).closest('section')!);
// The sections of the preview have selects of their own.
const typeSelect = () => screen.getByRole('combobox', { name: 'Typ' });

const save = () => fireEvent.click(screen.getByText('Entwurf speichern'));
const savedContent = async (call = 0) => {
  await waitFor(() => expect(api.pageSaveDraft).toHaveBeenCalledTimes(call + 1));
  return (api.pageSaveDraft as jest.Mock).mock.calls[call][2].content;
};

test('draws the loaded sections in the editable preview', async () => {
  load([HERO]);

  expect(await screen.findByText('Hallo')).toHaveAttribute('data-editable');
});

test('a draft save sends an edit back under the id of the section it was made in', async () => {
  load([HERO, ABOUT]);
  await screen.findByText('Hallo');

  setTextAndBlur(preview().getByRole('textbox', { name: 'Überschrift' }), 'Neue Überschrift');
  save();

  expect(await savedContent()).toEqual([HERO, { ...ABOUT, content: { heading: 'Neue Überschrift' } }]);
});

test('draws no header or footer, and a save sends them back unchanged', async () => {
  const header = section('h', 'header', 'classic', {});
  const footer = section('f', 'footer', 'large-cta', {});
  load([header, HERO, footer]);
  await screen.findByText('Hallo');

  expect(document.querySelector('header')).toBeNull();
  expect(document.querySelector('footer')).toBeNull();
  save();

  expect(await savedContent()).toEqual([header, HERO, footer]);
});

test('a new BLOG_POST page offers an editable title and saves one blog-post section', async () => {
  mockId = 'new';
  (api.pageCreate as jest.Mock).mockResolvedValue({ data: page([], 'BLOG_POST') });
  render(<PageEditor />);

  fireEvent.change(typeSelect(), { target: { value: 'BLOG_POST' } });
  setTextAndBlur(preview().getByRole('textbox', { name: 'Titel' }), 'Mein Beitrag');
  save();

  await waitFor(() => expect(api.pageCreate).toHaveBeenCalled());
  const [, body]: any[] = (api.pageCreate as jest.Mock).mock.calls[0];
  expect(body.content).toEqual([{
    id: 'post', type: 'blog-post', variant: 'default', visible: true, anchor: 'blog-post',
    content: { title: 'Mein Beitrag', content: '', date: '', author: '', excerpt: '', image: '' },
  }]);
  expect(body.content[0].content).not.toHaveProperty('tags');
});

test('switching the type to Blog-Beitrag and back leaves no empty post section behind', async () => {
  load([HERO]);
  await screen.findByText('Hallo');
  const type = typeSelect();

  fireEvent.change(type, { target: { value: 'BLOG_POST' } });
  expect(preview().getByRole('textbox', { name: 'Beitragstext' })).toBeInTheDocument();
  fireEvent.change(type, { target: { value: 'STANDARD' } });
  expect(preview().queryByRole('textbox', { name: 'Beitragstext' })).not.toBeInTheDocument();
  save();

  expect(await savedContent()).toEqual([HERO]);
});

test('an edit to another section while the type is Blog-Beitrag adds no post section', async () => {
  load([HERO]);
  await screen.findByText('Hallo');
  const type = typeSelect();

  fireEvent.change(type, { target: { value: 'BLOG_POST' } });
  setTextAndBlur(preview().getByText('Hallo'), 'Neu');
  fireEvent.change(type, { target: { value: 'STANDARD' } });
  save();

  expect(await savedContent()).toEqual([{ ...HERO, content: { title: 'Neu' } }]);
});

describe('moving a section', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  let scrollIntoView: jest.Mock;
  beforeEach(() => {
    stackSectionRects();
    scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView; // jsdom has none
  });
  afterEach(() => {
    jest.restoreAllMocks();
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  const handle = (place: number) => preview().getByRole('button', { name: `Section ${place} verschieben` });

  /** Moves the section at `place` down by one, with the keyboard. */
  const moveDown = (place: number) => pressToDrag(handle(place), 'ArrowDown', 'Space');

  test('saves it in its new place among all sections, hidden ones included, and keeps the focus on its handle', async () => {
    const hidden = { ...section('s3', 'services', 'default', {}), visible: false };
    load([HERO, hidden, ABOUT]);
    await screen.findByText('Hallo');
    handle(1).focus();

    await moveDown(1);
    await waitFor(() => expect(handle(2)).toHaveFocus());
    // Read out by dnd-kit's region alone, as the order changes underneath (spec §4).
    expect(preview().getAllByRole('status').map((region) => region.textContent)).toEqual(['Section an Position 2 von 2 abgelegt.', '']);
    // A drag does its own scrolling: only a move by button brings the controls into view afterwards.
    expect(scrollIntoView).not.toHaveBeenCalled();
    save();

    expect(await savedContent()).toEqual([hidden, ABOUT, HERO]);
  });

  const button = (place: number, direction: 'oben' | 'unten') =>
    preview().getByRole('button', { name: `Section ${place} nach ${direction} verschieben` });

  test('with a button, saves the new order, and the focus stays on the button, which went with its section', async () => {
    const services = section('s3', 'services', 'default', {});
    load([HERO, ABOUT, services]);
    await screen.findByText('Hallo');
    const down = button(1, 'unten');
    down.focus();

    fireEvent.click(down);

    expect(button(2, 'unten')).toBe(down);
    expect(down).toHaveFocus();
    save();
    expect(await savedContent()).toEqual([ABOUT, HERO, services]);
  });

  // A browser takes the focus from a `disabled` button: the one that now leads nowhere must not be one.
  test.each([
    ['last', 1, 'unten', 2],
    ['first', 2, 'oben', 1],
  ] as const)('with a button to the %s place, keeps the focus on that button and brings it into view', async (_, place, direction, now) => {
    load([HERO, ABOUT]);
    await screen.findByText('Hallo');
    const pressed = button(place, direction);
    pressed.focus();
    // Read at the time of the scroll: the handle has its new number only once the move is drawn.
    const labels: unknown[] = [];
    scrollIntoView.mockImplementation(function (this: Element) {
      labels.push(this.querySelector('.pe-drag-handle')!.getAttribute('aria-label'));
    });

    fireEvent.click(pressed);

    expect(button(now, direction)).toBe(pressed);
    expect(pressed).toHaveFocus();
    expect(pressed).toBeEnabled();
    expect(pressed).toHaveAttribute('aria-disabled', 'true');
    // The section, then its controls: of a section taller than the screen, the first alone can leave them off it.
    expect(labels).toEqual([`Section ${now} verschieben`, `Section ${now} verschieben`]);
    expect(scrollIntoView.mock.calls).toEqual([[{ block: 'nearest' }], [{ block: 'nearest' }]]);
    expect(scrollIntoView.mock.instances[0]).toBe(pressed.closest('.pe-section'));
    expect(scrollIntoView.mock.instances[1]).toBe(pressed.parentElement);
  });

  test('onto the post a new BLOG_POST page shows adds that post', async () => {
    (api.pageGet as jest.Mock).mockResolvedValue({ data: page([HERO], 'BLOG_POST') });
    render(<PageEditor />);
    await screen.findByText('Hallo');

    await moveDown(1);
    save();

    expect((await savedContent()).map((s: any) => s.id)).toEqual(['post', 's1']);
  });

  test('that leaves the post alone adds none, as the type can still change back', async () => {
    load([HERO, ABOUT]);
    await screen.findByText('Hallo');
    const type = typeSelect();

    fireEvent.change(type, { target: { value: 'BLOG_POST' } });
    await moveDown(1);
    fireEvent.change(type, { target: { value: 'STANDARD' } });
    save();

    expect(await savedContent()).toEqual([ABOUT, HERO]);
  });
});

test('a chosen variant is drawn at once and sent only by the next save, with the content as it was', async () => {
  load([HERO, ABOUT]);
  await screen.findByText('Hallo');

  fireEvent.change(preview().getByRole('combobox', { name: 'Variante für Section 1' }), { target: { value: 'split' } });

  expect(document.querySelector('.hero-split')).not.toBeNull();
  expect(api.pageSaveDraft).not.toHaveBeenCalled();
  save();
  expect(await savedContent()).toEqual([{ ...HERO, variant: 'split' }, ABOUT]);
});

describe('the controls of a section', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  beforeEach(() => {
    Element.prototype.scrollIntoView = jest.fn(); // jsdom has none
  });
  afterEach(() => {
    jest.restoreAllMocks();
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  const press = (name: string) => fireEvent.click(preview().getByRole('button', { name }));

  test('a removal the user agreed to is gone from the next save, one not agreed to is not', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    load([HERO, ABOUT]);
    await screen.findByText('Hallo');

    press('Section 1 entfernen');
    confirm.mockReturnValue(true);
    press('Section 2 entfernen');
    save();

    expect(await savedContent()).toEqual([HERO]);
    // One question for each click: the editor does not ask again.
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  test('a copy stands behind its original with an id and an anchor of its own, also the second time, and is edited on its own', async () => {
    load([HERO, ABOUT]);
    await screen.findByText('Hallo');

    press('Section 1 duplizieren');
    press('Section 1 duplizieren');
    // The first copy is the third section now: neither the original nor the other copy changes with it.
    setTextAndBlur(preview().getAllByText('Hallo')[2], 'Nur die Kopie');
    save();

    const saved = await savedContent();
    expect(saved.map((s: any) => s.anchor)).toEqual(['s1', 's1-3', 's1-2', 's2']);
    expect(new Set(saved.map((s: any) => s.id)).size).toBe(4);
    expect(saved).toEqual([
      HERO,
      { ...HERO, id: saved[1].id, anchor: 's1-3' },
      { ...HERO, id: saved[2].id, anchor: 's1-2', content: { title: 'Nur die Kopie' } },
      ABOUT,
    ]);
  });
});

describe('adding a section from the library', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  beforeEach(() => {
    Element.prototype.scrollIntoView = jest.fn(); // jsdom has none
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const addAt = (place: string, tile: string) => {
    fireEvent.click(preview().getByRole('button', { name: `Section hinzufügen ${place}` }));
    fireEvent.click(preview().getByRole('button', { name: tile }));
  };
  const added = (type: string, variant: any, anchor = type) =>
    ({ id: expect.stringMatching(UUID), type, variant, visible: true, anchor, content: definitionOf(type)!.defaultContent(variant) });

  test('inserts it with its default content, an id and an anchor of its own, at the chosen place, and saves nothing', async () => {
    load([HERO, ABOUT]);
    await screen.findByText('Hallo');

    addAt('nach Section 1', 'Kundenstimmen – grid');

    expect(api.pageSaveDraft).not.toHaveBeenCalled();
    save();
    expect(await savedContent()).toEqual([HERO, added('testimonials', 'grid'), ABOUT]);
  });

  test('gives each addition an id, an anchor and texts of its own', async () => {
    load([HERO]);
    await screen.findByText('Hallo');

    addAt('nach Section 1', 'Kundenstimmen – grid');
    addAt('nach Section 1', 'Kundenstimmen – grid');
    // The second one stands before the first.
    setTextAndBlur(preview().getAllByRole('textbox', { name: 'Autor' })[0], 'Nur diese');
    save();

    const [, second, first] = await savedContent();
    expect([second.anchor, first.anchor]).toEqual(['testimonials-2', 'testimonials']);
    expect(second.id).not.toBe(first.id);
    expect(second.content.items[0].author).toBe('Nur diese');
    expect(first.content.items[0].author).toBe('Name');
  });

  test('takes an anchor that no section has, a hidden one neither', async () => {
    const hidden = { ...section('testimonials', 'testimonials', 'grid', {}), visible: false };
    load([HERO, hidden]);
    await screen.findByText('Hallo');

    addAt('am Anfang', 'Kundenstimmen – grid');
    save();

    expect(await savedContent()).toEqual([added('testimonials', 'grid', 'testimonials-2'), HERO, hidden]);
  });

  test('with no section, the one place adds the first', async () => {
    load([]);
    await screen.findByText('Keine sichtbaren Sections.');
    expect(preview().getAllByRole('button', { name: /^Section hinzufügen/ })).toHaveLength(1);

    addAt('am Anfang', 'Text – default');
    save();

    expect(await savedContent()).toEqual([added('rich-text', 'default')]);
  });

  test.each([
    ['am Anfang', ['h', 'new', 's1', 'f']],
    ['nach Section 1', ['h', 's1', 'new', 'f']],
  ])('%s keeps a stored header first and a stored footer last', async (place, order) => {
    load([section('h', 'header', 'classic', {}), HERO, section('f', 'footer', 'large-cta', {})]);
    await screen.findByText('Hallo');

    addAt(place, 'Text – default');
    save();

    expect((await savedContent()).map((s: any) => (s.type === 'rich-text' ? 'new' : s.id))).toEqual(order);
  });

  test('on a BLOG_POST page without a stored post, goes behind the post the preview shows', async () => {
    (api.pageGet as jest.Mock).mockResolvedValue({ data: page([HERO], 'BLOG_POST') });
    render(<PageEditor />);
    await screen.findByText('Hallo');

    addAt('nach Section 2', 'Text – default');
    save();

    expect((await savedContent()).map((s: any) => s.type)).toEqual(['hero', 'blog-post', 'rich-text']);
  });

  test('beside another section while the type is Blog-Beitrag, adds no post section', async () => {
    load([HERO]);
    await screen.findByText('Hallo');
    const type = typeSelect();

    fireEvent.change(type, { target: { value: 'BLOG_POST' } });
    addAt('nach Section 1', 'Text – default');
    fireEvent.change(type, { target: { value: 'STANDARD' } });
    save();

    expect((await savedContent()).map((s: any) => s.type)).toEqual(['hero', 'rich-text']);
  });
});

test('keeping the server version after a conflict draws its sections and drops the local edit', async () => {
  const server = { ...HERO, content: { title: 'Vom Server' } };
  (api.pageSaveDraft as jest.Mock)
    .mockRejectedValueOnce({ status: 409, payload: { data: { ...page([server]), version: 2 } } })
    .mockResolvedValue({ data: page([server]) });
  load([HERO]);
  setTextAndBlur(await screen.findByText('Hallo'), 'Meine Änderung');
  save();

  fireEvent.click(await screen.findByText('Server-Version übernehmen'));

  expect(await screen.findByText('Vom Server')).toBeInTheDocument();
  expect(screen.queryByText('Meine Änderung')).not.toBeInTheDocument();
  save();
  expect(await savedContent(1)).toEqual([server]);
});
