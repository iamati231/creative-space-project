import React, { createContext, useContext, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import defaultContent from '../data/content';
import api from '../services/api';

const ContentContext = createContext(defaultContent);

export function ContentProvider({ children }) {
  const [content, setContent] = useState(defaultContent);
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
            const translations = normalizeTranslationMap(trResponse?.data || {});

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
            console.warn('Failed to load translations, falling back to default content', translationError);
          }
        }

        if (mounted) {
          setContent(buildContent(baseData));
        }
      } catch (error) {
        console.warn('Failed to load content from backend, using defaults', error);
        if (mounted) {
          setContent(defaultContent);
        }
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

function normalizeTranslationMap(input) {
  const out = {};
  Object.entries(input || {}).forEach(([key, value]) => {
    out[key] = value;
  });
  return out;
}

function applyNestedJsonTranslations(rawValue, rootKey, translations) {
  if (typeof rawValue !== 'string') return null;

  let parsed;
  try {
    parsed = JSON.parse(rawValue);
  } catch {
    return null;
  }

  if (!Array.isArray(parsed) && (typeof parsed !== 'object' || parsed === null)) {
    return null;
  }

  const cloned = JSON.parse(JSON.stringify(parsed));
  applyLeafTranslations(cloned, rootKey, translations, '');
  return JSON.stringify(cloned);
}

function applyLeafTranslations(node, rootKey, translations, path) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      const nextPath = path ? `${path}.${index}` : `${index}`;
      applyLeafTranslations(item, rootKey, translations, nextPath);
    });
    return;
  }

  if (typeof node === 'object' && node !== null) {
    Object.keys(node).forEach((key) => {
      const value = node[key];
      const nextPath = path ? `${path}.${key}` : key;

      if (typeof value === 'string') {
        const translationKey = `${rootKey}.${nextPath}`;
        if (typeof translations[translationKey] === 'string') {
          node[key] = translations[translationKey];
        }
      } else {
        applyLeafTranslations(value, rootKey, translations, nextPath);
      }
    });
  }
}

function parse(flat, key, fallback) {
  const val = flat[key];
  if (val === undefined || val === null) return fallback;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

function str(flat, key, fallback) {
  return flat[key] ?? fallback;
}

function buildContent(flat) {
  const d = defaultContent;
  return {
    header: {
      brand: str(flat, 'content.header.brand', d.header.brand),
      navLinks: parse(flat, 'content.header.navLinks', d.header.navLinks),
    },
    hero: {
      title: str(flat, 'content.hero.title', d.hero.title),
      subtitle: str(flat, 'content.hero.subtitle', d.hero.subtitle),
      buttons: parse(flat, 'content.hero.buttons', d.hero.buttons),
    },
    about: {
      sectionTitle: str(flat, 'content.about.sectionTitle', d.about.sectionTitle),
      heading: str(flat, 'content.about.heading', d.about.heading),
      badge: str(flat, 'content.about.badge', d.about.badge),
      paragraphs: parse(flat, 'content.about.paragraphs', d.about.paragraphs),
      stats: parse(flat, 'content.about.stats', d.about.stats),
      button: parse(flat, 'content.about.button', d.about.button),
      image: parse(flat, 'content.about.image', d.about.image),
    },
    services: {
      sectionTitle: str(flat, 'content.services.sectionTitle', d.services.sectionTitle),
      items: parse(flat, 'content.services.items', d.services.items),
    },
    portfolio: {
      sectionTitle: str(flat, 'content.portfolio.sectionTitle', d.portfolio.sectionTitle),
      slides: parse(flat, 'content.portfolio.slides', d.portfolio.slides),
    },
    blog: {
      sectionTitle: str(flat, 'content.blog.sectionTitle', d.blog.sectionTitle),
      readMoreLabel: str(flat, 'content.blog.readMoreLabel', d.blog.readMoreLabel),
      posts: parse(flat, 'content.blog.posts', d.blog.posts),
    },
    contact: {
      sectionTitle: str(flat, 'content.contact.sectionTitle', d.contact.sectionTitle),
      heading: str(flat, 'content.contact.heading', d.contact.heading),
      subtext: str(flat, 'content.contact.subtext', d.contact.subtext),
      info: parse(flat, 'content.contact.info', d.contact.info),
      socials: parse(flat, 'content.contact.socials', d.contact.socials),
      form: parse(flat, 'content.contact.form', d.contact.form),
    },
    footer: {
      brand: str(flat, 'content.footer.brand', d.footer.brand),
      tagline: str(flat, 'content.footer.tagline', d.footer.tagline),
      copyright: str(flat, 'content.footer.copyright', d.footer.copyright),
      navLinks: parse(flat, 'content.footer.navLinks', d.footer.navLinks),
      socials: parse(flat, 'content.footer.socials', d.footer.socials),
    },
  };
}
