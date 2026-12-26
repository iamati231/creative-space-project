import React, { useEffect, useMemo, useRef } from 'react';
import { useContent } from '../context/ContentContext';
import { useSettings } from '../context/SettingsContext';
import Header from './Header';
import Footer from './Footer';
import { PageRenderer } from '../sections/PageRenderer';
import { settingsToPage } from '../sections/settingsToPage';
import { startsWithHero } from '../sections/drawn';

// Until the cutover (24.3.1) the site keeps reading the Settings: its home page is built from them and drawn like any page.
function MainSite() {
  const content = useContent();
  const { getFeatureEnabled } = useSettings();
  const page = useMemo(() => settingsToPage(content), [content]);

  // A link from a CMS page (`/#about`) names a section that the browser cannot find before it is drawn. Once, and not after a later load.
  const arrived = useRef(false);
  useEffect(() => {
    if (content.isLoading || arrived.current) return;
    arrived.current = true;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [content.isLoading]);

  return (
    <>
      <Header overHero={startsWithHero(page, getFeatureEnabled)} />
      <PageRenderer page={page} mode="live" loading={Boolean(content.isLoading)} />
      <Footer />
    </>
  );
}

export default MainSite;
