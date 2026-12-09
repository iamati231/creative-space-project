import React from 'react';
import { useParams } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import { PageRenderer } from '../sections/PageRenderer';
import { usePage } from '../sections/usePage';

/**
 * A page as the pages API serves it, drawn the way the site draws its home page. Until the cutover (24.3.1) `/` keeps reading
 * the Settings and nothing links here: the route exists so that the E2E test can draw the home page from the mirror next to
 * the site and compare the two, which is the proof that the mirror is ready to take over. The cutover replaces it.
 */
function MirrorPage() {
  const slug = useParams().slug as string; // the route has no other form
  const state = usePage(slug);

  return (
    <>
      <Header />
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
