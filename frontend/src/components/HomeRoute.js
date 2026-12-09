import MainSite from './MainSite';

// Until the cutover (24.3.1) the site reads the Settings and `/` is MainSite. A build made for the E2E tests
// (REACT_APP_ENABLE_MIRROR_ROUTE=true, which only docker-compose.ci.yml sets) has the entry that can also draw a page of the pages API
// (MirrorEntry). The flag is a build-time constant and the entry is required inside the condition, so in every other build the entry
// and the code of the mirror page are not in the bundle at all: nothing for a visitor to find.
export default process.env.REACT_APP_ENABLE_MIRROR_ROUTE === 'true' ? require('./MirrorEntry').default : MainSite;
