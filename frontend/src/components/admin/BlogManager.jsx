import React, { useEffect, useMemo, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { slugify } from '../../utils/slug';

const BLOG_KEY = 'content.blog.posts';

const emptyPost = {
  title: '',
  excerpt: '',
  content: '',
  image: '',
  author: '',
  date: '',
};

function BlogManager() {
  const { token } = useAuth();
  const [dePosts, setDePosts] = useState([]);
  const [enPosts, setEnPosts] = useState([]);
  const [editingIndex, setEditingIndex] = useState(null);
  const [draft, setDraft] = useState({ de: emptyPost, en: emptyPost });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadPosts();
  }, []);

  const displayPosts = useMemo(() => dePosts, [dePosts]);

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
    } catch (error) {
      console.error('Fehler beim Laden der Blog-Posts', error);
      setMessage('❌ Blogdaten konnten nicht geladen werden');
    }
  };

  const savePosts = async (nextDePosts, nextEnPosts) => {
    const normalizedDePosts = nextDePosts.map((p) => normalizePost(p));
    const normalizedEnPosts = nextEnPosts.map((p) => normalizePost(p));

    await api.updateSetting(token, BLOG_KEY, JSON.stringify(normalizedDePosts));

    await Promise.all(
      normalizedEnPosts.flatMap((post, postIndex) => (
        Object.entries(post)
          .filter(([, value]) => typeof value === 'string')
          .map(([field, value]) => api.saveTranslation(token, {
            key: `${BLOG_KEY}.${postIndex}.${field}`,
            langCode: 'en',
            value,
            category: 'CONTENT',
          }))
      )),
    );

    setDePosts(normalizedDePosts);
    setEnPosts(normalizedEnPosts);
    setMessage('✅ Blog gespeichert');
    setTimeout(() => setMessage(''), 2500);
  };

  const startCreate = () => {
    const nextDate = new Date().toISOString().slice(0, 10);
    setEditingIndex(-1);
    setDraft({
      de: { ...emptyPost, date: nextDate },
      en: { ...emptyPost, date: nextDate },
    });
  };

  const startEdit = (index) => {
    setEditingIndex(index);
    setDraft({
      de: { ...emptyPost, ...(dePosts[index] || {}) },
      en: { ...emptyPost, ...(enPosts[index] || dePosts[index] || {}) },
    });
  };

  const updateDraft = (lang, field, value) => {
    setDraft((prev) => ({
      ...prev,
      [lang]: {
        ...prev[lang],
        [field]: value,
      },
    }));
  };

  const saveDraft = async () => {
    if (!draft.de.title.trim()) {
      setMessage('❌ Deutscher Titel ist erforderlich');
      return;
    }

    setSaving(true);
    try {
      const nextDePosts = [...dePosts];
      const nextEnPosts = [...enPosts];

      if (editingIndex === -1) {
        nextDePosts.unshift(normalizePost(draft.de));
        nextEnPosts.unshift(normalizePost(draft.en));
      } else {
        nextDePosts[editingIndex] = normalizePost(draft.de);
        nextEnPosts[editingIndex] = normalizePost(draft.en);
      }

      await savePosts(nextDePosts, nextEnPosts);
      setEditingIndex(null);
      setDraft({ de: emptyPost, en: emptyPost });
    } catch (error) {
      console.error('Fehler beim Speichern', error);
      setMessage('❌ Speichern fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  const removePost = async (index) => {
    setSaving(true);
    try {
      const nextDe = dePosts.filter((_, i) => i !== index);
      const nextEn = enPosts.filter((_, i) => i !== index);
      await savePosts(nextDe, nextEn);
    } catch (error) {
      console.error('Fehler beim Löschen', error);
      setMessage('❌ Löschen fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  const requestFieldTranslation = async (field, sourceLang, targetLang) => {
    const sourceValue = draft[sourceLang][field] || '';
    if (!sourceValue.trim()) {
      return false;
    }

    const tempKey = `${BLOG_KEY}.draft.${field}`;

    await api.saveTranslation(token, {
      key: tempKey,
      langCode: sourceLang,
      value: sourceValue,
      category: 'CONTENT',
    });

    const response = await api.autoTranslate(token, {
      key: tempKey,
      sourceLang,
      targetLang,
      category: 'CONTENT',
    });

    const translatedValue = response?.data?.value || '';
    updateDraft(targetLang, field, translatedValue);
    return true;
  };

  const translateField = async (field, sourceLang, targetLang) => {
    setSaving(true);
    setMessage(`🔄 Übersetze ${field}: ${sourceLang.toUpperCase()} → ${targetLang.toUpperCase()}...`);

    try {
      const translated = await requestFieldTranslation(field, sourceLang, targetLang);
      if (!translated) {
        setMessage(`⚠️ Kein ${sourceLang.toUpperCase()}-Inhalt für ${field}`);
        return;
      }

      setMessage(`✅ ${field} übersetzt`);
      setTimeout(() => setMessage(''), 2000);
    } catch (error) {
      console.error('Fehler bei Auto-Übersetzung', error);
      setMessage(`❌ Übersetzung für ${field} fehlgeschlagen: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const translatePost = async (sourceLang, targetLang) => {
    const fields = ['title', 'excerpt', 'content', 'author'];
    setSaving(true);

    try {
      let translatedCount = 0;
      for (const field of fields) {
        // eslint-disable-next-line no-await-in-loop
        const translated = await requestFieldTranslation(field, sourceLang, targetLang);
        if (translated) translatedCount += 1;
      }

      if (translatedCount === 0) {
        setMessage(`⚠️ Keine Inhalte in ${sourceLang.toUpperCase()} zum Übersetzen gefunden`);
        return;
      }

      setMessage(`✅ ${translatedCount} Felder ${sourceLang.toUpperCase()} → ${targetLang.toUpperCase()} übersetzt`);
    } catch (error) {
      console.error(error);
      setMessage(`❌ Beitrag konnte nicht vollständig übersetzt werden: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const renderField = (field, label, multiline = false) => (
    <div className="form-group" key={field}>
      <label>{label}</label>
      {multiline ? (
        <textarea
          className="content-textarea"
          rows={field === 'content' ? 8 : 4}
          value={draft.de[field] || ''}
          onChange={(e) => updateDraft('de', field, e.target.value)}
        />
      ) : (
        <input value={draft.de[field] || ''} onChange={(e) => updateDraft('de', field, e.target.value)} />
      )}
      <button className="btn-translate" disabled={saving} onClick={() => translateField(field, 'de', 'en')}>
        DE → EN
      </button>
    </div>
  );

  return (
    <AdminLayout>
      <div className="content-editor-page">
        <h1>Blog-Verwaltung (DE ↔ EN)</h1>
        <p className="page-subtitle">Beiträge inkl. Langtext pflegen, automatisch übersetzen und manuell nachbearbeiten.</p>
        {message && <div className="save-message">{message}</div>}

        <button className="btn-save" disabled={saving} onClick={startCreate}><i className="fas fa-plus"></i> Neuer Beitrag</button>

        {editingIndex !== null && (
          <div className="content-section split-view" style={{ marginTop: '1rem' }}>
            <h2>{editingIndex === -1 ? 'Neuer Beitrag' : 'Beitrag bearbeiten'}</h2>
            <div className="split-grid">
              <div className="lang-column">
                <h3>Deutsch</h3>
                {renderField('title', 'Titel')}
                {renderField('excerpt', 'Kurztext', true)}
                {renderField('content', 'Inhalt (Langtext)', true)}
                {renderField('image', 'Bild-URL')}
                {renderField('author', 'Autor')}
                {renderField('date', 'Datum (YYYY-MM-DD)')}
              </div>

              <div className="translate-column">
                <button className="btn-translate" disabled={saving} onClick={() => translatePost('de', 'en')}>DE → EN (alles)</button>
                <button className="btn-translate" disabled={saving} onClick={() => translatePost('en', 'de')}>EN → DE (alles)</button>
                <button className="btn-save" disabled={saving} onClick={saveDraft}>Speichern</button>
                <button className="btn-cancel" disabled={saving} onClick={() => setEditingIndex(null)}>Abbrechen</button>
              </div>

              <div className="lang-column">
                <h3>English</h3>
                {Object.entries({
                  title: 'Title',
                  excerpt: 'Excerpt',
                  content: 'Content (long text)',
                  image: 'Image URL',
                  author: 'Author',
                  date: 'Date (YYYY-MM-DD)',
                }).map(([field, label]) => (
                  <div className="form-group" key={field}>
                    <label>{label}</label>
                    {field === 'excerpt' || field === 'content' ? (
                      <textarea
                        className="content-textarea"
                        rows={field === 'content' ? 8 : 4}
                        value={draft.en[field] || ''}
                        onChange={(e) => updateDraft('en', field, e.target.value)}
                      />
                    ) : (
                      <input value={draft.en[field] || ''} onChange={(e) => updateDraft('en', field, e.target.value)} />
                    )}
                    <button className="btn-translate" disabled={saving} onClick={() => translateField(field, 'en', 'de')}>
                      EN → DE
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="content-section" style={{ marginTop: '1rem' }}>
          <h2>Beiträge</h2>
          {displayPosts.map((post, index) => (
            <div className="content-item" key={`${slugify(post.title)}-${index}`}>
              <strong>{post.title}</strong>
              <p>{post.excerpt}</p>
              <p><code>/blog/{slugify(post.title)}</code></p>
              <div className="editor-actions">
                <button className="btn-edit" onClick={() => startEdit(index)}>Bearbeiten</button>
                <button className="btn-cancel" onClick={() => removePost(index)}>Löschen</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AdminLayout>
  );
}

function safeParsePosts(rawValue) {
  if (!rawValue) return [];
  try {
    const parsed = JSON.parse(rawValue);
    return Array.isArray(parsed) ? parsed.map((post) => normalizePost(post)) : [];
  } catch {
    return [];
  }
}

function applyTranslationsToPosts(basePosts, translations) {
  return basePosts.map((post, index) => {
    const translated = { ...post };

    Object.keys(translated).forEach((field) => {
      const key = `${BLOG_KEY}.${index}.${field}`;
      if (typeof translations[key] === 'string') {
        translated[field] = translations[key];
      }
    });

    return normalizePost(translated);
  });
}

function normalizePost(post) {
  return {
    ...emptyPost,
    ...post,
    content: post?.content || post?.excerpt || '',
  };
}

export default BlogManager;
