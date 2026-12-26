import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { applyNestedJsonTranslationsTracked } from '../utils/translationUtils';

function parse(flat, key, fallback) {
  const val = flat[key];
  if (val === undefined || val === null) return fallback;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function str(flat, key, fallback = '') {
  return flat[key] ?? fallback;
}

function buildContent(flat) {
  const blogPosts = parse(flat, 'content.blog.posts', []);
  const visiblePosts = Array.isArray(blogPosts)
    ? blogPosts.filter((post) => post?.published !== false)
    : [];

  return {
    header: {
      brand:    str(flat, 'content.header.brand'),
      navLinks: parse(flat, 'content.header.navLinks', []),
    },
    hero: {
      title:    str(flat, 'content.hero.title'),
      subtitle: str(flat, 'content.hero.subtitle'),
      buttons:  parse(flat, 'content.hero.buttons', {}),
    },
    about: {
      sectionTitle: str(flat, 'content.about.sectionTitle'),
      heading:      str(flat, 'content.about.heading'),
      badge:        str(flat, 'content.about.badge'),
      paragraphs:   parse(flat, 'content.about.paragraphs', []),
      stats:        parse(flat, 'content.about.stats', []),
      button:       parse(flat, 'content.about.button', {}),
      image:        parse(flat, 'content.about.image', {}),
    },
    services: {
      sectionTitle: str(flat, 'content.services.sectionTitle'),
      items:        parse(flat, 'content.services.items', []),
    },
    portfolio: {
      sectionTitle: str(flat, 'content.portfolio.sectionTitle'),
      slides:       parse(flat, 'content.portfolio.slides', []),
    },
    blog: {
      sectionTitle:  str(flat, 'content.blog.sectionTitle'),
      readMoreLabel: str(flat, 'content.blog.readMoreLabel'),
      posts:         visiblePosts,
    },
    contact: {
      sectionTitle: str(flat, 'content.contact.sectionTitle'),
      heading:      str(flat, 'content.contact.heading'),
      subtext:      str(flat, 'content.contact.subtext'),
      info:         parse(flat, 'content.contact.info', {}),
      socials:      parse(flat, 'content.contact.socials', []),
      form:         parse(flat, 'content.contact.form', {}),
    },
    footer: {
      brand:     str(flat, 'content.footer.brand'),
      tagline:   str(flat, 'content.footer.tagline'),
      copyright: str(flat, 'content.footer.copyright'),
      navLinks:  parse(flat, 'content.footer.navLinks', []),
      socials:   parse(flat, 'content.footer.socials', []),
    },
    blockOrder: parse(flat, 'content.page.blockOrder', [
      { id: 'hero',      enabled: true },
      { id: 'about',     enabled: true },
      { id: 'services',  enabled: true },
      { id: 'portfolio', enabled: true },
      { id: 'blog',      enabled: true },
      { id: 'contact',   enabled: true },
    ]),
    customSections: parse(flat, 'content.page.customSections', []),
  };
}

const EMPTY_CONTENT = buildContent({});

export const ContentContext = createContext(EMPTY_CONTENT);

export function ContentProvider({ children }) {
  const [content, setContent] = useState(EMPTY_CONTENT);
  const [loadError, setLoadError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const { i18n } = useTranslation();
  const currentLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  // Flat set of translation keys that were applied in the last load (e.g. 'content.hero.title',
  // 'content.header.navLinks.0.label'). Empty when viewing in German (the base language).
  const translatedPaths = useRef(new Set());

  // Set document language on every UI language change.
  useEffect(() => {
    document.documentElement.lang = currentLang;
  }, [currentLang]);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);

    const loadContent = async () => {
      try {
        const baseResponse = await api.fetchContent('de');
        if (!baseResponse.success || !baseResponse.data) {
          if (mounted) setLoadError(true);
          return;
        }

        const baseData = { ...baseResponse.data };
        const applied = new Set();

        if (currentLang !== 'de') {
          try {
            const trResponse = await api.getTranslationsForLanguage(currentLang);
            const translations = trResponse?.data || {};

            Object.keys(baseData).forEach((key) => {
              const direct = translations[key];
              if (typeof direct === 'string') {
                baseData[key] = direct;
                applied.add(key);
                return;
              }

              const { json, translatedPaths: nested } = applyNestedJsonTranslationsTracked(baseData[key], key, translations);
              if (json !== null) {
                baseData[key] = json;
                nested.forEach((p) => applied.add(p));
              }
            });
          } catch (translationError) {
            console.warn('Failed to load translations, falling back to base content', translationError);
          }
        }

        if (mounted) {
          translatedPaths.current = applied;
          setContent(buildContent(baseData));
          setLoadError(false);
        }
      } catch (error) {
        console.warn('Failed to load content from backend', error);
        if (mounted) setLoadError(true);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    loadContent();

    return () => {
      mounted = false;
    };
  }, [currentLang]);

  // Returns the language of a content path (e.g. 'content.hero.title', 'content.header.navLinks.0.label').
  // 'de' for German fallback, currentLang for a path that received a translation, '' for unknown.
  const langOf = useCallback((path) => {
    const paths = translatedPaths.current;
    if (paths.has(path)) return currentLang;
    // A whole flat key was directly replaced (e.g. 'content.hero.buttons') — all its leaves inherit.
    const parts = path.split('.');
    for (let i = parts.length - 1; i >= 1; i--) {
      if (paths.has(parts.slice(0, i).join('.'))) return currentLang;
    }
    return 'de';
  }, [currentLang]);

  return (
    <ContentContext.Provider value={{ ...content, loadError, isLoading, langOf }}>
      {isLoading && (
        <p
          role="status"
          style={{
            position: 'absolute',
            width: 1,
            height: 1,
            padding: 0,
            margin: -1,
            overflow: 'hidden',
            clip: 'rect(0,0,0,0)',
            whiteSpace: 'nowrap',
            border: 0,
          }}
        >
          Inhalte werden geladen …
        </p>
      )}
      {loadError && (
        <div
          role="alert"
          data-testid="content-load-error-banner"
          style={{
            background: '#fef3c7',
            color: '#92400e',
            textAlign: 'center',
            padding: '0.6rem 1rem',
            fontSize: '0.85rem',
            borderBottom: '1px solid #fde68a',
          }}
        >
          Inhalte konnten nicht geladen werden – einige Bereiche sind evtl. leer.{' '}
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginLeft: '0.5rem',
              textDecoration: 'underline',
              background: 'none',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              font: 'inherit',
              padding: 0,
            }}
          >
            Erneut versuchen
          </button>
        </div>
      )}
      {children}
    </ContentContext.Provider>
  );
}

export function useContent() {
  return useContext(ContentContext);
}

/**
 * Around the sections of a page of the pages API. Its content is not translated, so it is German whatever the UI language is, and the
 * Settings' translations say nothing about it; only the blog posts it lists still come from the Settings. `rootLang` is the language of
 * what surrounds the sections, for a mark that is left out where a text is in the language around it.
 */
export function PageContentProvider({ children }) {
  const content = useContent();
  const langOf = (path) => (path.startsWith('content.blog.posts.') ? content.langOf?.(path) ?? 'de' : 'de');
  return <ContentContext.Provider value={{ ...content, langOf, rootLang: 'de' }}>{children}</ContentContext.Provider>;
}
