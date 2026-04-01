import React, { createContext, useContext, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { applyNestedJsonTranslations } from '../utils/translationUtils';

function parse(flat, key, fallback) {
  const val = flat[key];
  if (val === undefined || val === null) return fallback;
  try {
    return JSON.parse(val);
  } catch {
    return val;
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

const ContentContext = createContext(EMPTY_CONTENT);

export function ContentProvider({ children }) {
  const [content, setContent] = useState(EMPTY_CONTENT);
  const { i18n } = useTranslation();
  const currentLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];

  useEffect(() => {
    let mounted = true;

    const loadContent = async () => {
      try {
        const baseResponse = await api.fetchContent('de');
        if (!baseResponse.success || !baseResponse.data) return;

        const baseData = { ...baseResponse.data };

        if (currentLang !== 'de') {
          try {
            const trResponse = await api.getTranslationsForLanguage(currentLang);
            const translations = trResponse?.data || {};

            Object.keys(baseData).forEach((key) => {
              const direct = translations[key];
              if (typeof direct === 'string') {
                baseData[key] = direct;
                return;
              }

              const patchedJson = applyNestedJsonTranslations(baseData[key], key, translations);
              if (patchedJson !== null) {
                baseData[key] = patchedJson;
              }
            });
          } catch (translationError) {
            console.warn('Failed to load translations, falling back to base content', translationError);
          }
        }

        if (mounted) {
          setContent(buildContent(baseData));
        }
      } catch (error) {
        console.warn('Failed to load content from backend', error);
      }
    };

    loadContent();

    return () => {
      mounted = false;
    };
  }, [currentLang]);

  return <ContentContext.Provider value={content}>{children}</ContentContext.Provider>;
}

export function useContent() {
  return useContext(ContentContext);
}
