import React, { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import { PageContentProvider } from '../context/ContentContext';
import { useSettings } from '../context/SettingsContext';
import { PageRenderer as Sections } from '../sections/PageRenderer';
import { usePage } from '../sections/usePage';
import { isDrawn, startsWithHero } from '../sections/drawn';

/**
 * The public page at `/:slug`: the published sections of the CMS page (/api/pages/{slug}), drawn the way the site draws its home
 * page, between header and footer. Used in multi-page and hybrid mode (issue #42).
 */
export default function PublicPage() {
  const { slug } = useParams();
  const state = usePage(slug);
  const { getFeatureEnabled } = useSettings();

  // What went wrong can be English and is no news to a visitor: it goes to the console.
  useEffect(() => {
    if (state.status === 'error') console.error(state.message);
  }, [state]);

  if (state.status === 'loading') return null;
  if (state.status !== 'ready') {
    return (
      <main lang="de" style={{ padding: '4rem', textAlign: 'center' }}>
        {state.status === 'missing' ? (
          <h1>404 – Seite nicht gefunden</h1>
        ) : (
          <p role="alert">Die Seite konnte nicht geladen werden. Bitte versuchen Sie es später erneut.</p>
        )}
      </main>
    );
  }

  const { page } = state;
  const drawn = page.sections.filter((section) => isDrawn(section, 'live', getFeatureEnabled));
  // A hero and a blog post bring the h1 of the page. Any other page is named by its title, in view only if there is nothing to draw.
  const hasHeading = drawn.some((section) => (section.type === 'hero' || section.type === 'blog-post') && section.content.title?.trim());

  return (
    <>
      <Header />
      <PageContentProvider>
        {/* The header is fixed. A hero is made to lie under it; anything else starts below it. */}
        <main lang="de" className={startsWithHero(page, getFeatureEnabled) ? 'public-page' : 'public-page public-page--below-header'}>
          {!hasHeading && <h1 className={drawn.length > 0 ? 'sr-only' : 'page-title'}>{page.title}</h1>}
          <Sections page={page} mode="live" />
        </main>
      </PageContentProvider>
      <Footer />
    </>
  );
}
