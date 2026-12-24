import React from 'react';
import Header from './Header';
import Footer from './Footer';
import { PageRenderer } from '../sections/PageRenderer';
import { usePage } from '../sections/usePage';
import { startsWithHero } from '../sections/drawn';
import { useSettings } from '../context/SettingsContext';

/**
 * A page as the pages API serves it, drawn the way the site draws its home page. Until the cutover (24.3.1) `/` keeps reading the
 * Settings; `HomeRoute` mounts this at `/?mirror=<slug>` in a build that asks for it, so that the E2E tests can draw the home
 * page from the mirror next to the site and compare the two: the proof that the mirror is ready to take over. The cutover replaces it.
 */
function MirrorPage({ slug }: { slug: string }) {
  const state = usePage(slug);
  const { getFeatureEnabled } = useSettings();
  // While the page loads the header stays as it is; after that it follows what is under it, a message included.
  const overHero = state.status === 'loading' || (state.status === 'ready' && startsWithHero(state.page, getFeatureEnabled));

  return (
    <>
      <Header overHero={overHero} />
      {state.status === 'ready' && <PageRenderer page={state.page} mode="live" />}
      {state.status === 'missing' && <p data-testid="mirror-page-missing">Diese Seite gibt es nicht.</p>}
      {state.status === 'error' && (
        <p role="alert" data-testid="mirror-page-error">
          {state.message}
        </p>
      )}
      <Footer />
    </>
  );
}

export default MirrorPage;
