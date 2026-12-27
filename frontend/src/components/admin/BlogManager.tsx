import React, { useEffect, useMemo, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { slugify } from '../../utils/slug';

const BLOG_KEY = 'content.blog.posts';
const TRANSLATABLE_FIELDS = ['title', 'excerpt', 'content'];

type BlogPost = {
  title: string;
  excerpt: string;
  content: string;
  image: string;
  author: string;
  date: string;
  published: boolean;
};

const emptyPost = {
  title: '',
  excerpt: '',
  content: '',
  image: '',
  author: '',
  date: '',
  published: true,
};

// Today in the browser's time zone. toISOString() gives the UTC day, which in Germany is still the day before just after midnight.
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

function BlogManager() {
  const { token } = useAuth();
  const [dePosts, setDePosts] = useState<BlogPost[]>([]);
  const [enPosts, setEnPosts] = useState<BlogPost[]>([]);
  const [openIndex, setOpenIndex] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState({
    de: { ...emptyPost, date: today() },
    en: { ...emptyPost, date: today() },
  });

  useEffect(() => {
    loadPosts();
  }, []);

  const hasPosts = useMemo(() => dePosts.length > 0, [dePosts]);

  const loadPosts = async () => {
    try {
      const [settingsResponse, allTranslationsResponse] = await Promise.all([
        api.getSettingsByCategory(token, 'CONTENT'),
        api.getAllTranslations(token),
      ]);

      const setting = settingsResponse?.data?.find((s) => s.key === BLOG_KEY);
      const parsedDe = safeParsePosts(setting?.value);
      const enTranslations = allTranslationsResponse?.data?.en || {};
      const parsedEn = applyTranslationsToPosts(parsedDe, enTranslations);

      setDePosts(parsedDe);
      setEnPosts(parsedEn);
      setDrafts(createDraftMap(parsedDe, parsedEn));
    } catch (error) {
      console.error('Fehler beim Laden der Blog-Posts', error);
      setMessage('❌ Blogdaten konnten nicht geladen werden');
    }
  };

  const persistAllPosts = async (nextDePosts, nextEnPosts) => {
    const normalizedDePosts = nextDePosts.map(normalizePost);
    const normalizedEnPosts = nextEnPosts.map(normalizePost);

    await api.updateSetting(token, BLOG_KEY, JSON.stringify(normalizedDePosts));

    await Promise.all(
      normalizedEnPosts.flatMap((post, postIndex) => TRANSLATABLE_FIELDS.map(async (field) => {
        const key = `${BLOG_KEY}.${postIndex}.${field}`;
        const value = String(post[field] || '').trim();

        if (value) {
          await api.saveTranslation(token, {
            key,
            langCode: 'en',
            value,
            category: 'CONTENT',
          });
        } else {
          try {
            await api.deleteTranslation(token, key, 'en');
          } catch {
            // ignore missing translation rows
          }
        }
      })),
    );

    setDePosts(normalizedDePosts);
    setEnPosts(normalizedEnPosts);
    setDrafts(createDraftMap(normalizedDePosts, normalizedEnPosts));
  };

  const updateDraft = (index, lang, field, value) => {
    setDrafts((prev) => ({
      ...prev,
      [index]: {
        ...(prev[index] || { de: { ...emptyPost }, en: { ...emptyPost } }),
        [lang]: {
          ...(prev[index]?.[lang] || { ...emptyPost }),
          [field]: value,
        },
      },
    }));
  };

  const updateCreateDraft = (lang, field, value) => {
    setCreateDraft((prev) => ({
      ...prev,
      [lang]: {
        ...prev[lang],
        [field]: value,
      },
    }));
  };

  const openCreateModal = () => {
    const date = today();
    setCreateDraft({
      de: { ...emptyPost, date },
      en: { ...emptyPost, date },
    });
    setCreateModalOpen(true);
  };

  const createPost = async (published) => {
    if (!createDraft.de.title.trim()) {
      setMessage('❌ Deutscher Titel ist erforderlich');
      return;
    }

    setSaving(true);
    try {
      const nextDePosts = [...dePosts, normalizePost({ ...createDraft.de, published })];
      const nextEnPosts = [...enPosts, normalizePost({ ...createDraft.en, published })];
      await persistAllPosts(nextDePosts, nextEnPosts);

      const newIndex = nextDePosts.length - 1;
      setOpenIndex(newIndex);
      setCreateModalOpen(false);
      setMessage('✅ Neuer Beitrag erstellt');
      setTimeout(() => setMessage(''), 2000);
    } catch (error) {
      console.error(error);
      setMessage(`❌ Erstellen fehlgeschlagen: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const savePost = async (index) => {
    const draft = drafts[index];
    if (!draft?.de?.title?.trim()) {
      setMessage('❌ Deutscher Titel ist erforderlich');
      return;
    }

    setSaving(true);
    try {
      const nextDePosts = [...dePosts];
      const nextEnPosts = [...enPosts];
      nextDePosts[index] = normalizePost(draft.de);
      nextEnPosts[index] = normalizePost(draft.en);

      await persistAllPosts(nextDePosts, nextEnPosts);
      setMessage('✅ Beitrag gespeichert');
      setTimeout(() => setMessage(''), 2000);
    } catch (error) {
      console.error(error);
      setMessage(`❌ Speichern fehlgeschlagen: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const removePost = async (index) => {
    setSaving(true);
    try {
      const nextDe = dePosts.filter((_, i) => i !== index);
      const nextEn = enPosts.filter((_, i) => i !== index);
      await persistAllPosts(nextDe, nextEn);
      setOpenIndex((prev) => (prev === index ? null : prev));
      setMessage('✅ Beitrag gelöscht');
      setTimeout(() => setMessage(''), 2000);
    } catch (error) {
      console.error(error);
      setMessage(`❌ Löschen fehlgeschlagen: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const togglePublished = async (index) => {
    setSaving(true);
    try {
      const nextDePosts = [...dePosts];
      const nextEnPosts = [...enPosts];
      const nextState = !Boolean(nextDePosts[index]?.published);
      nextDePosts[index] = normalizePost({ ...nextDePosts[index], published: nextState });
      nextEnPosts[index] = normalizePost({ ...nextEnPosts[index], published: nextState });
      await persistAllPosts(nextDePosts, nextEnPosts);
      setMessage(nextState ? '✅ Beitrag veröffentlicht' : '📝 Beitrag als Draft markiert');
      setTimeout(() => setMessage(''), 2000);
    } catch (error) {
      setMessage(`❌ Statuswechsel fehlgeschlagen: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const requestFieldTranslation = async (index, field, sourceLang, targetLang) => {
    const sourceValue = drafts[index]?.[sourceLang]?.[field] || '';
    if (!sourceValue.trim()) return false;

    const tempKey = `${BLOG_KEY}.draft.${index}.${field}`;
    await api.saveTranslation(token, { key: tempKey, langCode: sourceLang, value: sourceValue, category: 'CONTENT' });

    const response = await api.autoTranslate(token, { key: tempKey, sourceLang, targetLang, category: 'CONTENT' });
    updateDraft(index, targetLang, field, response?.data?.value || '');
    return true;
  };

  const translateField = async (index, field, sourceLang, targetLang) => {
    setSaving(true);
    try {
      const translated = await requestFieldTranslation(index, field, sourceLang, targetLang);
      if (!translated) {
        setMessage(`⚠️ Kein ${sourceLang.toUpperCase()}-Inhalt in ${field}`);
        return;
      }
      setMessage(`✅ ${field}: ${sourceLang.toUpperCase()} → ${targetLang.toUpperCase()}`);
      setTimeout(() => setMessage(''), 1800);
    } catch (error) {
      setMessage(`❌ Übersetzung fehlgeschlagen: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const translatePost = async (index, sourceLang, targetLang) => {
    setSaving(true);
    try {
      let translatedCount = 0;
      for (const field of TRANSLATABLE_FIELDS) {
        // eslint-disable-next-line no-await-in-loop
        const translated = await requestFieldTranslation(index, field, sourceLang, targetLang);
        if (translated) translatedCount += 1;
      }

      if (translatedCount === 0) {
        setMessage(`⚠️ Keine ${sourceLang.toUpperCase()}-Inhalte zum Übersetzen gefunden`);
        return;
      }

      setMessage(`✅ ${translatedCount} Felder: ${sourceLang.toUpperCase()} → ${targetLang.toUpperCase()}`);
      setTimeout(() => setMessage(''), 1800);
    } catch (error) {
      setMessage(`❌ Gesamtübersetzung fehlgeschlagen: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const renderTextField = (index, lang, field, label, rows = 1) => {
    const value = drafts[index]?.[lang]?.[field] || '';
    return (
      <div className="form-group" key={`${lang}-${field}`}>
        <label>{label}</label>
        {rows > 1 ? (
          <textarea className="content-textarea" rows={rows} value={value} onChange={(e) => updateDraft(index, lang, field, e.target.value)} />
        ) : (
          <input type="text" value={value} onChange={(e) => updateDraft(index, lang, field, e.target.value)} />
        )}
      </div>
    );
  };

  const renderCreateField = (lang, field, label, rows = 1) => {
    const value = createDraft[lang][field] || '';
    return (
      <div className="form-group" key={`${lang}-${field}`}>
        <label>{label}</label>
        {rows > 1 ? (
          <textarea className="content-textarea" rows={rows} value={value} onChange={(e) => updateCreateDraft(lang, field, e.target.value)} />
        ) : (
          <input type="text" value={value} onChange={(e) => updateCreateDraft(lang, field, e.target.value)} />
        )}
      </div>
    );
  };

  return (
    <AdminLayout>
      <div className="content-editor-page">
        <h1>Blog-Verwaltung (Accordion)</h1>
        <p className="page-subtitle">Jeder Beitrag in eigenem Bereich, klare Übersetzungsrichtung und stabile Bearbeitung ohne Reload.</p>
        {message && <div className="save-message">{message}</div>}

        <div className="blog-top-actions">
          <button className="btn-save" disabled={saving} onClick={openCreateModal}>
            <i className="fas fa-plus"></i> Neuer Beitrag
          </button>
        </div>

        {createModalOpen && (
          <div className="blog-modal-backdrop">
            <div className="blog-modal">
              <h2>Neuen Blogeintrag erstellen</h2>
              <div className="blog-editor-columns">
                <div className="lang-column">
                  <h3>Deutsch</h3>
                  {renderCreateField('de', 'title', 'Titel')}
                  {renderCreateField('de', 'excerpt', 'Kurztext', 3)}
                  {renderCreateField('de', 'content', 'Inhalt', 6)}
                  {renderCreateField('de', 'image', 'Bild-URL')}
                  {renderCreateField('de', 'author', 'Autor')}
                  {renderCreateField('de', 'date', 'Datum (YYYY-MM-DD)')}
                </div>
                <div className="lang-column">
                  <h3>English (optional)</h3>
                  {renderCreateField('en', 'title', 'Title')}
                  {renderCreateField('en', 'excerpt', 'Excerpt', 3)}
                  {renderCreateField('en', 'content', 'Content', 6)}
                </div>
              </div>
              <div className="blog-actions-bottom">
                <button className="btn-save" disabled={saving} onClick={() => createPost(true)}>Erstellen & veröffentlichen</button>
                <button className="btn-translate" disabled={saving} onClick={() => createPost(false)}>Als Draft erstellen</button>
                <button className="btn-cancel" disabled={saving} onClick={() => setCreateModalOpen(false)}>Abbrechen</button>
              </div>
            </div>
          </div>
        )}

        <div className="content-section blog-posts-section">
          <h2>Beiträge</h2>
          {!hasPosts && <p>Noch keine Beiträge vorhanden.</p>}

          {dePosts.map((post, index) => {
            const isOpen = openIndex === index;
            const slug = slugify(post.title || `post-${index}`);

            return (
              <div key={`${slug}-${index}`} className="blog-accordion-item">
                <button type="button" className="blog-accordion-header" onClick={() => setOpenIndex((prev) => (prev === index ? null : index))}>
                  <span>{post.title || `Beitrag ${index + 1}`} {!post.published && <em style={{ color: '#f59e0b', marginLeft: 6 }}>(Draft)</em>}</span>
                  <span className="blog-accordion-meta">{post.date || 'Kein Datum'} · {post.author || 'Ohne Autor'}</span>
                  <i className={`fas ${isOpen ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
                </button>

                {isOpen && (
                  <div className="blog-accordion-panel">
                    <div className="blog-editor-columns">
                      <div className="lang-column">
                        <h3>Deutsch</h3>
                        {renderTextField(index, 'de', 'title', 'Titel')}
                        <button className="btn-translate" disabled={saving} onClick={() => translateField(index, 'title', 'de', 'en')}>DE → EN</button>
                        {renderTextField(index, 'de', 'excerpt', 'Kurztext', 3)}
                        <button className="btn-translate" disabled={saving} onClick={() => translateField(index, 'excerpt', 'de', 'en')}>DE → EN</button>
                        {renderTextField(index, 'de', 'content', 'Inhalt', 8)}
                        <button className="btn-translate" disabled={saving} onClick={() => translateField(index, 'content', 'de', 'en')}>DE → EN</button>
                        {renderTextField(index, 'de', 'image', 'Bild-URL')}
                        {renderTextField(index, 'de', 'author', 'Autor')}
                        {renderTextField(index, 'de', 'date', 'Datum (YYYY-MM-DD)')}
                      </div>

                      <div className="lang-column">
                        <h3>English</h3>
                        {renderTextField(index, 'en', 'title', 'Title')}
                        <button className="btn-translate" disabled={saving} onClick={() => translateField(index, 'title', 'en', 'de')}>DE ← EN</button>
                        {renderTextField(index, 'en', 'excerpt', 'Excerpt', 3)}
                        <button className="btn-translate" disabled={saving} onClick={() => translateField(index, 'excerpt', 'en', 'de')}>DE ← EN</button>
                        {renderTextField(index, 'en', 'content', 'Content', 8)}
                        <button className="btn-translate" disabled={saving} onClick={() => translateField(index, 'content', 'en', 'de')}>DE ← EN</button>
                      </div>
                    </div>

                    <div className="blog-actions-bottom">
                      <button className="btn-translate" disabled={saving} onClick={() => translatePost(index, 'de', 'en')}>DE → EN (alle Texte)</button>
                      <button className="btn-translate" disabled={saving} onClick={() => translatePost(index, 'en', 'de')}>DE ← EN (alle Texte)</button>
                      <button className="btn-save" disabled={saving} onClick={() => togglePublished(index)}>
                        {drafts[index]?.de?.published ? 'Unpublish (Draft)' : 'Publish'}
                      </button>
                      <button className="btn-save" disabled={saving} onClick={() => savePost(index)}>Speichern</button>
                      <button className="btn-cancel" disabled={saving} onClick={() => removePost(index)}>Löschen</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </AdminLayout>
  );
}

function createDraftMap(dePosts, enPosts) {
  const length = Math.max(dePosts.length, enPosts.length);
  const map = {};
  for (let i = 0; i < length; i += 1) {
    map[i] = { de: normalizePost(dePosts[i]), en: normalizePost(enPosts[i] || dePosts[i]) };
  }
  return map;
}

function safeParsePosts(rawValue) {
  if (!rawValue) return [];
  try {
    const parsed = JSON.parse(rawValue);
    return Array.isArray(parsed) ? parsed.map(normalizePost) : [];
  } catch {
    return [];
  }
}

function applyTranslationsToPosts(basePosts, translations) {
  return basePosts.map((post, index) => {
    const translated = { ...post };
    TRANSLATABLE_FIELDS.forEach((field) => {
      const key = `${BLOG_KEY}.${index}.${field}`;
      if (typeof translations[key] === 'string' && translations[key].trim()) translated[field] = translations[key];
    });
    return normalizePost(translated);
  });
}

function normalizePost(post: Partial<BlogPost> = {}) {
  return { ...emptyPost, ...post, content: post.content || post.excerpt || '', published: post.published !== false };
}

export default BlogManager;
