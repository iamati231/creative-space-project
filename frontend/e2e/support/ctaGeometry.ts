import { expect, type Frame, type Page } from '@playwright/test';

/**
 * The two buttons of a hero, measured in a real browser: what the specs that check them share (hero-actions.spec.ts). `measureCtas`
 * reads the geometry of the page as it is drawn, `expectCtas` judges it. Nothing here knows how the buttons are made: they are the
 * `a.btn-primary` and the `a.btn-secondary` inside the section that the selector names.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface Ctas {
  /** The width of the viewport the page is laid out in (the iframe's own, for a preview). */
  viewport: number;
  /** The width the page needs: more than the viewport is a horizontal scroll bar. */
  pageWidth: number;
  /** The room the buttons have: the content box of the element that holds the group of the two. */
  room: number;
  primary: Box;
  secondary: Box;
  /** The paragraph above the buttons (null when there is none). */
  lead: Box | null;
  /** The buttons that draw their text or icon outside of themselves, or that cut it off. */
  clipped: string[];
  /** How far the content of each button (its text and its icon) is from the middle of the button, sideways and up/down. */
  off: { primary: [number, number]; secondary: [number, number] };
  /** How far the icon of each button is from the middle of the first line of its text, up/down. */
  iconOff: { primary: number; secondary: number };
}

export function measureCtas(where: Page | Frame, selector: string): Promise<Ctas> {
  return where.evaluate((sel) => {
    const hero = document.querySelector(sel);
    if (!hero) throw new Error(`nothing matches ${sel}`);
    const primary = hero.querySelector<HTMLElement>('a.btn-primary');
    const secondary = hero.querySelector<HTMLElement>('a.btn-secondary');
    if (!primary || !secondary) throw new Error(`${sel} has no two buttons`);

    const box = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
    const parts = (button: HTMLElement) => {
      const text: DOMRect[] = [];
      const all: DOMRect[] = [];
      let icon: DOMRect | null = null;
      button.childNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          text.push(...Array.from(range.getClientRects()));
          all.push(...Array.from(range.getClientRects()));
        } else if (node instanceof Element) {
          const r = node.getBoundingClientRect();
          all.push(r);
          if (!icon) icon = r;
        }
      });
      return { text, all, icon };
    };
    const judge = (button: HTMLElement) => {
      const own = button.getBoundingClientRect();
      const { text, all, icon } = parts(button);
      const outside = all.some((r) => r.left < own.left - 0.5 || r.right > own.right + 0.5 || r.top < own.top - 0.5 || r.bottom > own.bottom + 0.5);
      const cut = button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1;
      const left = Math.min(...all.map((r) => r.left));
      const right = Math.max(...all.map((r) => r.right));
      const top = Math.min(...all.map((r) => r.top));
      const bottom = Math.max(...all.map((r) => r.bottom));
      const firstLine = text.length ? text.reduce((a, b) => (b.top < a.top ? b : a)) : null;
      const iconBox = icon as DOMRect | null;
      return {
        clipped: outside || cut,
        off: [(left + right) / 2 - (own.left + own.right) / 2, (top + bottom) / 2 - (own.top + own.bottom) / 2] as [number, number],
        iconOff: iconBox && firstLine ? (iconBox.top + iconBox.bottom) / 2 - (firstLine.top + firstLine.bottom) / 2 : 0,
      };
    };

    const group = primary.parentElement as HTMLElement;
    const holder = (group.parentElement ?? group) as HTMLElement;
    const style = getComputedStyle(holder);
    const room = holder.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const lead = hero.querySelector('.hero-subtitle');
    const p = judge(primary);
    const s = judge(secondary);
    return {
      viewport: document.documentElement.clientWidth,
      pageWidth: document.documentElement.scrollWidth,
      room,
      primary: box(primary.getBoundingClientRect()),
      secondary: box(secondary.getBoundingClientRect()),
      lead: lead ? box(lead.getBoundingClientRect()) : null,
      clipped: [p.clipped ? 'primary' : '', s.clipped ? 'secondary' : ''].filter(Boolean),
      off: { primary: p.off, secondary: s.off },
      iconOff: { primary: p.iconOff, secondary: s.iconOff },
    };
  }, selector);
}

/** side by side, one above the other, or something else (shifted against each other, overlapping). */
export function arrangementOf({ primary: p, secondary: s }: Ctas): 'row' | 'column' | 'neither' {
  if (Math.abs(p.top - s.top) <= 1 && s.left >= p.right - 0.5) return 'row';
  if (Math.abs(p.left - s.left) <= 1 && s.top >= p.bottom - 0.5) return 'column';
  return 'neither';
}

/** A phone: the widest screen that is asked to stack the buttons whatever the room is. */
export const PHONE = 430;
/**
 * The room (px) from which two buttons side by side are the layout, and below which they are stacked; between the two either is fine.
 * The CSS needs 432px for two columns of 13rem and the gap (.hero-buttons in App.css): these are that, a little either way.
 */
export const ROOM_FOR_ROW = 440;
export const ROOM_FOR_COLUMN = 420;
/** The widest a button is where the two are side by side: two columns of 17rem and the gap are 35rem (.hero-buttons in App.css), a button needs no more. */
export const MAX_WIDTH_IN_A_ROW = (35 * 16 - 16) / 2;
/** The height every button has at least (the touch target of the project's own rule). */
export const MIN_HEIGHT = 44;
/** The space between the two buttons, side by side or stacked: 1rem. */
export const GAP = 16;

const fmt = (b: Box) => `x ${b.left.toFixed(1)}…${b.right.toFixed(1)}, y ${b.top.toFixed(1)}…${b.bottom.toFixed(1)}`;

/** Judges one measurement. Soft: a run lists every width and variant that is wrong, not only the first. */
export function expectCtas(c: Ctas, where: string): void {
  const at = `${where} @${c.viewport}px (room ${Math.round(c.room)}px)`;
  const { primary: p, secondary: s } = c;

  expect.soft(Math.abs(p.width - s.width), `${at}: the buttons are ${p.width.toFixed(1)} and ${s.width.toFixed(1)} wide`).toBeLessThanOrEqual(1);
  expect.soft(Math.abs(p.height - s.height), `${at}: the buttons are ${p.height.toFixed(1)} and ${s.height.toFixed(1)} high`).toBeLessThanOrEqual(1);
  expect.soft(Math.min(p.height, s.height), `${at}: a button is lower than ${MIN_HEIGHT}px`).toBeGreaterThanOrEqual(MIN_HEIGHT - 0.01);

  const arrangement = arrangementOf(c);
  expect.soft(arrangement, `${at}: the buttons are neither side by side nor stacked (primary ${fmt(p)}; secondary ${fmt(s)})`).not.toBe('neither');
  if (c.viewport <= PHONE || c.room < ROOM_FOR_COLUMN) {
    expect.soft(arrangement, `${at}: a phone, or too little room for two buttons, and they are not stacked`).toBe('column');
  } else if (c.room >= ROOM_FOR_ROW) {
    expect.soft(arrangement, `${at}: room for two buttons side by side, and they are not`).toBe('row');
  }
  if (arrangement === 'row') {
    expect.soft(Math.abs(s.left - p.right - GAP), `${at}: ${(s.left - p.right).toFixed(1)}px between the buttons`).toBeLessThanOrEqual(1);
    expect.soft(p.width, `${at}: buttons side by side that are ${p.width.toFixed(1)}px wide, wider than they need to be`).toBeLessThanOrEqual(MAX_WIDTH_IN_A_ROW + 1);
  } else if (arrangement === 'column') {
    expect.soft(Math.abs(s.top - p.bottom - GAP), `${at}: ${(s.top - p.bottom).toFixed(1)}px between the buttons`).toBeLessThanOrEqual(1);
  }

  expect.soft(c.pageWidth, `${at}: the page is wider than the screen`).toBeLessThanOrEqual(c.viewport);
  expect.soft(Math.min(p.left, s.left), `${at}: a button starts left of the screen`).toBeGreaterThanOrEqual(-0.5);
  expect.soft(Math.max(p.right, s.right), `${at}: a button ends right of the screen`).toBeLessThanOrEqual(c.viewport + 0.5);
  expect.soft(c.clipped, `${at}: the text or the icon of a button is outside of it or cut off`).toEqual([]);
  if (c.lead) expect.soft(Math.min(p.top, s.top) - c.lead.bottom, `${at}: a button overlaps the text above it`).toBeGreaterThanOrEqual(-0.5);

  for (const [name, off] of Object.entries(c.off)) {
    expect.soft(Math.abs(off[0]), `${at}: the ${name} button's content is ${off[0].toFixed(1)}px off the middle sideways`).toBeLessThanOrEqual(2);
    expect.soft(Math.abs(off[1]), `${at}: the ${name} button's content is ${off[1].toFixed(1)}px off the middle up/down`).toBeLessThanOrEqual(2);
  }
  for (const [name, off] of Object.entries(c.iconOff)) {
    expect.soft(Math.abs(off), `${at}: the ${name} button's icon is ${off.toFixed(1)}px off the middle of its first line`).toBeLessThanOrEqual(3);
  }
}
