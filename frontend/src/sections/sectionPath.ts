/**
 * A copy of `obj` with `value` at the dot-separated `path` (`items.2.title`): the nodes on the path are new, all others are shared.
 * The fields of a section are optional, so a missing node is made on the way: an array when the next segment is a number.
 */
export function setAtPath<T extends object>(obj: T, path: string, value: unknown): T {
  const [key, ...rest] = path.split('.');
  const copy: any = Array.isArray(obj) ? [...obj] : { ...obj };
  copy[key] = rest.length ? setAtPath(copy[key] ?? (/^\d+$/.test(rest[0]) ? [] : {}), rest.join('.'), value) : value;
  return copy;
}
