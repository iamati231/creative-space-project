import { setAtPath } from './sectionPath';

describe('setAtPath', () => {
  it('sets a top-level field and leaves the original alone', () => {
    const original = { title: 'a' };
    expect(setAtPath(original, 'title', 'b')).toEqual({ title: 'b' });
    expect(original).toEqual({ title: 'a' });
  });

  it('indexes into an array and reuses every node off the path', () => {
    const original = { items: [{ title: 'a' }, { title: 'b' }] };
    const result = setAtPath(original, 'items.1.title', 'c');
    expect(result.items).toEqual([{ title: 'a' }, { title: 'c' }]);
    expect(result.items[0]).toBe(original.items[0]);
    expect(original.items[1]).toEqual({ title: 'b' });
  });

  it('copies every node on a deep path', () => {
    const original = { a: { b: { c: 1 } } };
    const result = setAtPath(original, 'a.b.c', 2);
    expect(result).toEqual({ a: { b: { c: 2 } } });
    expect(result).not.toBe(original);
    expect(result.a).not.toBe(original.a);
    expect(result.a.b).not.toBe(original.a.b);
    expect(original.a.b.c).toBe(1);
  });

  it('creates a missing object on the way', () => {
    expect(setAtPath({}, 'button.label', 'x')).toEqual({ button: { label: 'x' } });
  });

  it('creates a missing array when the next segment is a number', () => {
    expect(setAtPath({}, 'paragraphs.0', 'x')).toEqual({ paragraphs: ['x'] });
  });
});
