import React from 'react';
import { useLocation } from 'react-router-dom';
import MainSite from './MainSite';
import MirrorPage from './MirrorPage';

// The site at `/`, or, at `/?mirror=<slug>`, the page of that slug drawn from the pages API: at the same address as the site, so with
// the same header and footer, which is what lets the E2E tests compare the two pixel for pixel. See HomeRoute for who gets this.
export default function MirrorEntry() {
  const slug = new URLSearchParams(useLocation().search).get('mirror');
  return slug ? <MirrorPage slug={slug} /> : <MainSite />;
}
