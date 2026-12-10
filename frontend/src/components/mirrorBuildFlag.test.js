import fs from 'fs';
import path from 'path';

// The temporary mirror entry (/?mirror=<slug>, until the cutover) belongs to the E2E build only. HomeRoute.test.js pins what the code does
// with the flag; this pins who sets it: the Dockerfile builds without the entry unless asked, and no compose file but the CI one asks.

const FRONTEND = path.resolve(__dirname, '../..');
const ROOT = path.resolve(FRONTEND, '..');
const FLAG = 'REACT_APP_ENABLE_MIRROR_ROUTE';

describe('who turns the mirror entry on', () => {
  it('the Dockerfile builds without it unless asked: the default is "false"', () => {
    const dockerfile = fs.readFileSync(path.join(FRONTEND, 'Dockerfile'), 'utf8');
    expect(dockerfile).toMatch(new RegExp('^ARG ' + FLAG + '=false\\s*$', 'm'));
    expect(dockerfile).toContain('ENV ' + FLAG + '=$' + FLAG);
  });

  it('no compose file but the CI one mentions it, and the CI one sets it to "true"', () => {
    const composeFiles = fs.readdirSync(ROOT).filter((name) => /^docker-compose.*\.ya?ml$/.test(name));
    // the loop below proves nothing if it does not see the CI file or the production one
    expect(composeFiles).toEqual(expect.arrayContaining(['docker-compose.ci.yml', 'docker-compose.yml']));

    composeFiles.forEach((name) => {
      const text = fs.readFileSync(path.join(ROOT, name), 'utf8');
      if (name === 'docker-compose.ci.yml') {
        expect(text).toMatch(new RegExp(FLAG + ':\\s*"true"'));
      } else {
        expect(name + ' mentions the flag: ' + text.includes(FLAG)).toBe(name + ' mentions the flag: false');
      }
    });
  });
});
