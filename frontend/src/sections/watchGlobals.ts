/** For the tests that a render writes nothing global; the control test in PageRenderer.preview.test.tsx keeps it honest. */
export function watchGlobals() {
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
    writes,
    /** Everything written since the watch began, the root element's attributes included. */
    done: () => {
      const attributes = observer.takeRecords().map((record) => `root.${record.attributeName}`);
      observer.disconnect();
      spies.forEach((spy) => spy.mockRestore());
      return [...writes, ...attributes];
    },
  };
}
