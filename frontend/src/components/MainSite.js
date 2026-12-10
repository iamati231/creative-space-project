import React, { useMemo } from 'react';
import { useContent } from '../context/ContentContext';
import Header from './Header';
import Footer from './Footer';
import { PageRenderer } from '../sections/PageRenderer';
import { settingsToPage } from '../sections/settingsToPage';

// Until the cutover (24.3.1) the site keeps reading the Settings: its home page is built from them and drawn like any page.
function MainSite() {
  const content = useContent();
  const page = useMemo(() => settingsToPage(content), [content]);

  return (
    <>
      <Header />
      <PageRenderer page={page} mode="live" loading={Boolean(content.isLoading)} />
      <Footer />
    </>
  );
}

export default MainSite;
