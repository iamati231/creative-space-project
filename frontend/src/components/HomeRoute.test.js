jest.mock('./MainSite', () => ({ __esModule: true, default: () => null }));
jest.mock('./MirrorEntry', () => ({ __esModule: true, default: () => null }));

const FLAG = 'REACT_APP_ENABLE_MIRROR_ROUTE';

function theEntryOfABuildWith(flag) {
  let entry;
  jest.isolateModules(() => {
    if (flag === undefined) delete process.env[FLAG];
    else process.env[FLAG] = flag;
    entry = { home: require('./HomeRoute').default, site: require('./MainSite').default, mirror: require('./MirrorEntry').default };
  });
  return entry;
}

describe('the entry at / (temporary mirror, until the cutover)', () => {
  const original = process.env[FLAG];
  afterEach(() => {
    if (original === undefined) delete process.env[FLAG];
    else process.env[FLAG] = original;
  });

  it('is the site itself in a build that does not ask for the mirror: there is no entry to find', () => {
    [undefined, 'false'].forEach((flag) => {
      const { home, site } = theEntryOfABuildWith(flag);
      expect(home).toBe(site);
    });
  });

  it('is turned on by exactly "true", not by anything that merely looks like yes', () => {
    ['1', 'TRUE', 'yes', ''].forEach((flag) => {
      const { home, site } = theEntryOfABuildWith(flag);
      expect(home).toBe(site);
    });
  });

  it('is the entry that can draw a mirrored page in a build that asks for it', () => {
    const { home, mirror } = theEntryOfABuildWith('true');
    expect(home).toBe(mirror);
  });
});
