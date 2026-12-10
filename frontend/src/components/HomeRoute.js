import MainSite from './MainSite';

// Until the cutover (24.3.1) the site reads the Settings and `/` is MainSite. A build made for the E2E tests
// (REACT_APP_ENABLE_MIRROR_ROUTE=true, which only docker-compose.ci.yml sets) has the entry that can also draw a page of the pages API
// (MirrorEntry). The flag is a build-time constant and the entry is required inside the condition, so in a build that sets the flag to
// anything but "true" (the Dockerfile sets "false") the entry and the code of the mirror page are not in the bundle at all: nothing for
// a visitor to find. A build that leaves the flag unset (a plain `yarn build`) still bundles them but never mounts them: only the exact
// "true" turns the entry on (HomeRoute.test.js), and mirrorBuildFlag.test.js pins who sets it.
export default process.env.REACT_APP_ENABLE_MIRROR_ROUTE === 'true' ? require('./MirrorEntry').default : MainSite;
