import React, { useState, useEffect, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import { unstable_usePrompt as usePrompt, useNavigate, useParams } from 'react-router-dom';
import { arrayMove } from '@dnd-kit/sortable';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { safeHref } from '../../utils/safeUrl';
import { PageRenderer } from '../../sections/PageRenderer';
import type { Section, SectionType } from '../../sections/schema';
import { setAtPath } from '../../sections/sectionPath';
import { duplicateSection, newId, uniqueAnchor } from '../../sections/sectionOps';
import { definitionOf } from '../../sections/registry';
import './PageEditor.css';

type PageState = 'DRAFT' | 'PUBLISHED' | 'PUBLISHED_WITH_DRAFT' | 'UNPUBLISHED';
type PageType = 'STANDARD' | 'BLOG_POST' | 'BLOG_INDEX';

interface SeoFields {
  title: string;
  description: string;
  keywords: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  canonicalUrl: string;
  robotsIndex: boolean;
}

interface RevisionView {
  id: number;
  pageId: number;
  slug: string;
  title: string;
  home: boolean;
  type: PageType;
  navVisible: boolean;
  navOrder: number;
  seo: Partial<SeoFields> | null;
  content: unknown;
  translationsSnapshot: unknown;
  createdAt: string;
}

/** What the form is filled from. */
type Revision = Omit<RevisionView, 'id' | 'pageId' | 'createdAt'>;

/** The empty form of a new page, for a page that has no revision at all. */
const BLANK: Revision = {
  slug: '', title: '', home: false, type: 'STANDARD', navVisible: true, navOrder: 0, seo: null, content: [],
  translationsSnapshot: null,
};

const DEFAULT_SEO: SeoFields = {
  title: '', description: '', keywords: '', ogTitle: '', ogDescription: '', ogImage: '', canonicalUrl: '',
  robotsIndex: true,
};

// Drops empty text fields rather than storing clutter (PageService stores exactly the object it is sent).
function cleanSeo(seo: SeoFields): Partial<SeoFields> {
  const entries = Object.entries(seo).filter(([key, value]) => key === 'robotsIndex' || String(value).trim() !== '');
  return Object.fromEntries(entries) as Partial<SeoFields>;
}

/** The fields of a blog post that have no editor on the page: they keep inputs, the rest is typed into the preview. */
interface BlogPostFields {
  excerpt: string;
  image: string;
  /** Comma-separated in the UI, like seo.keywords; the schema stores it as string[] (#50). */
  tags: string;
}

const DEFAULT_BLOG_POST: BlogPostFields = { excerpt: '', image: '', tags: '' };

/** A BLOG_POST page is its `blog-post` section. A page without one gets this one, to show and edit: the library offers none. */
const NEW_POST: Section = {
  id: 'post', type: 'blog-post', variant: 'default', visible: true, anchor: 'blog-post',
  content: { title: '', content: '', date: '', author: '' },
};

const findPost = (sections: Section[]) => sections.find(s => s.type === 'blog-post');

const withPost = (sections: Section[]) => (findPost(sections) ? sections : [...sections, NEW_POST]);

function extractBlogPost(sections: Section[]): BlogPostFields {
  const post: any = findPost(sections)?.content ?? {};
  return {
    excerpt: post.excerpt ?? '',
    image: post.image ?? '',
    tags: Array.isArray(post.tags) ? post.tags.join(', ') : '',
  };
}

function mergeBlogPost(sections: Section[], { excerpt, image, tags }: BlogPostFields): Section[] {
  const post = findPost(sections);
  const tagList = tags.split(',').map(t => t.trim()).filter(Boolean);
  return sections.map(s => {
    if (s !== post) return s;
    // Taken out before the spread: without tags the stored key has to go.
    const { tags: _, ...content } = s.content;
    return { ...s, content: { ...content, excerpt, image, ...(tagList.length > 0 ? { tags: tagList } : {}) } } as Section;
  });
}

/** What the form holds. */
interface Form {
  slug: string;
  title: string;
  home: boolean;
  type: PageType;
  navVisible: boolean;
  navOrder: number;
  sections: Section[];
  blogPost: BlogPostFields;
  seo: SeoFields;
}

/** What a save sends of the form. Two forms that send the same have nothing unsaved between them. */
function sentFields({ slug, title, home, type, navVisible, navOrder, sections, blogPost, seo }: Form) {
  return {
    slug,
    title,
    home,
    type,
    navVisible,
    navOrder,
    content: type === 'BLOG_POST' ? mergeBlogPost(withPost(sections), blogPost) : sections,
    seo: cleanSeo(seo),
  };
}

/** The form as a revision fills it. */
function formOf(src: Revision): Form {
  const loaded = Array.isArray(src.content) ? (src.content as Section[]) : [];
  return {
    slug: src.slug,
    title: src.title,
    home: src.home,
    type: src.type,
    navVisible: src.navVisible,
    navOrder: src.navOrder,
    sections: loaded,
    blogPost: extractBlogPost(loaded),
    seo: { ...DEFAULT_SEO, ...(src.seo || {}) },
  };
}

const LEAVE_WARNING = 'Es gibt ungespeicherte Änderungen. Seite trotzdem verlassen?';

interface PageView {
  id: number;
  state: PageState;
  version: number;
  draftRevisionId: number | null;
  publishedRevisionId: number | null;
  draft: RevisionView | null;
  published: RevisionView | null;
  lastModified: string;
}

const STATE_LABEL: Record<PageState, string> = {
  DRAFT: 'Entwurf',
  PUBLISHED: 'Veröffentlicht',
  PUBLISHED_WITH_DRAFT: 'Veröffentl. + Entwurf',
  UNPUBLISHED: 'Unveröffentlicht',
};

function slugify(value: string) {
  return value.toLowerCase().trim()
    .replace(/[äÄ]/g, 'ae').replace(/[öÖ]/g, 'oe').replace(/[üÜ]/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/** What "Meine Version erzwingen" has to do again. */
type Action = 'save' | 'publish' | 'unpublish' | 'discard';

interface ConflictDialogProps {
  serverPage: PageView;
  onKeepServer: () => void;
  onOverwrite: () => void;
}

function ConflictDialog({ serverPage, onKeepServer, onOverwrite }: ConflictDialogProps) {
  const src = serverPage.draft ?? serverPage.published;
  return (
    <div className="pe-modal-backdrop">
      <div className="pe-modal" role="alertdialog" aria-labelledby="pe-conflict-title">
        <h2 id="pe-conflict-title"><i className="fas fa-exclamation-triangle" /> Bearbeitungskonflikt</h2>
        <p>Diese Seite wurde zwischenzeitlich von jemand anderem geändert.</p>
        <div className="pe-conflict-info">
          <strong>Aktuelle Server-Version:</strong>
          <ul>
            <li>Titel: {src?.title}</li>
            <li>Slug: /{src?.slug}</li>
            <li>Status: {STATE_LABEL[serverPage.state]}</li>
            <li>Version: {serverPage.version}</li>
          </ul>
        </div>
        <div className="pe-modal-actions">
          <button className="pe-btn pe-btn--secondary" onClick={onKeepServer}>
            Server-Version übernehmen
          </button>
          <button className="pe-btn pe-btn--danger" onClick={onOverwrite}>
            Meine Version erzwingen
          </button>
        </div>
      </div>
    </div>
  );
}

function PageEditor() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new' || id === undefined;
  const { token } = useAuth();
  const navigate = useNavigate();

  const [page, setPage] = useState<PageView | null>(null);
  const [revisions, setRevisions] = useState<RevisionView[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<{ server: PageView; action: Action } | null>(null);
  const [showRevisions, setShowRevisions] = useState(false);

  // Form state
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [home, setHome] = useState(false);
  const [navVisible, setNavVisible] = useState(true);
  const [navOrder, setNavOrder] = useState(0);
  const [pageType, setPageType] = useState<PageType>('STANDARD');
  const [slugTouched, setSlugTouched] = useState(false);
  const [seo, setSeo] = useState<SeoFields>(DEFAULT_SEO);
  const [sections, setSections] = useState<Section[]>([]);
  const [blogPost, setBlogPost] = useState<BlogPostFields>(DEFAULT_BLOG_POST);
  // What a save would have sent of the form as last loaded or saved (`sentFields`, as JSON). '' until a page is loaded; a new
  // page starts from the empty form, so that there is nothing to lose before something is entered.
  const saved = useRef(isNew ? JSON.stringify(sentFields(formOf(BLANK))) : '');
  // The revision the form was last filled from. A page just unpublished has its translations only here.
  const source = useRef<Revision | null>(null);

  const populateForm = useCallback(async (p: PageView) => {
    let src: Revision | null = p.draft ?? p.published;
    if (!src) {
      // Neither (unpublished, or the only draft discarded): the page's last content is its newest revision. Fetched here, so
      // that it is the history after a discard. Nothing can be saved meanwhile: the form still holds the discarded text.
      setLoading(true);
      const res: any = await api.pageRevisions(token, p.id).catch(() => null);
      setLoading(false);
      if (!res) {
        setError('Seite konnte nicht geladen werden.');
        return;
      }
      const history: RevisionView[] = res.data ?? [];
      setRevisions(history);
      src = history[0] ?? BLANK;
    }
    source.current = src;
    const form = formOf(src);
    setTitle(form.title);
    setSlug(form.slug);
    setHome(form.home);
    setNavVisible(form.navVisible);
    setNavOrder(form.navOrder);
    setPageType(form.type);
    setSlugTouched(!!form.slug);
    setSeo(form.seo);
    setSections(form.sections);
    setBlogPost(form.blogPost);
    saved.current = JSON.stringify(sentFields(form));
  }, [token]);

  // The page this editor has just created. The form holds what was sent and what was typed since: the load of its new address
  // must not replace that, and `page` has the create request's answer already.
  const created = useRef<number | null>(null);

  useEffect(() => {
    if (isNew) return;
    const numId = Number(id);
    // For that one load: the same address opened again later (back and forward) fills the form as usual.
    const keepForm = created.current === numId;
    created.current = null;
    Promise.all([
      keepForm ? null : api.pageGet(token, numId),
      api.pageRevisions(token, numId),
    ]).then(async ([pageRes, revRes]: any[]) => {
      if (pageRes) {
        setPage(pageRes.data);
        await populateForm(pageRes.data);
      }
      setRevisions(revRes.data ?? []);
    }).catch(() => setError('Seite konnte nicht geladen werden.'))
      .finally(() => setLoading(false));
  }, [id, isNew, token, populateForm]);

  const notify = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 2500);
  };

  const handleTitleChange = (v: string) => {
    setTitle(v);
    if (!slugTouched) setSlug(slugify(v));
  };

  const fields = sentFields({ slug, title, home, type: pageType, navVisible, navOrder, sections, blogPost, seo });
  // What the preview draws and what a save sends: one list, so that they cannot disagree.
  const { content } = fields;

  // Leaving with unsaved changes is asked about first (#124). The answer is read when leaving, which can be before the next
  // render, and the inline text that is still being typed is in the DOM only (Editable): hence refs and a query, no state.
  const current = useRef('');
  current.current = JSON.stringify(fields);
  const leaving = useRef(false);
  const unsaved = useCallback(() => !leaving.current && saved.current !== ''
    && (current.current !== saved.current || document.querySelector('[data-uncommitted]') !== null), []);

  usePrompt({
    // Not for the same address (a link to an anchor), nor for the editor's own move to the page it has just created.
    when: ({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname
      && nextLocation.pathname !== `/admin/pages/${created.current}` && unsaved(),
    message: LEAVE_WARNING,
  });

  // Reload, close and links out of the app: the browser asks, in its own words.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!unsaved()) return;
      event.preventDefault();
      event.returnValue = ''; // Chrome before 119 asks only with this
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // Logout takes the login and the editor with it: asked before, not when the address changes.
  const beforeLogout = () => {
    if (unsaved() && !window.confirm(LEAVE_WARNING)) return false;
    leaving.current = true;
    return true;
  };

  // The preview can show the post section before the state holds it: an edit or a move of that one adds it first, or it would be lost.
  const withPostFor = (prev: Section[], ...ids: string[]) =>
    (pageType === 'BLOG_POST' && ids.some(id => !prev.some(s => s.id === id)) ? withPost(prev) : prev);

  const onSectionsChange = (sectionId: string, path: string, value: unknown) =>
    setSections(prev => withPostFor(prev, sectionId)
      .map(s => (s.id === sectionId ? setAtPath(s, `content.${path}`, value) as Section : s)));

  // By id in the whole list: the preview draws only some of the sections.
  const onReorder = (activeId: string, overId: string) =>
    setSections(prev => {
      const list = withPostFor(prev, activeId, overId);
      const from = list.findIndex(s => s.id === activeId);
      const to = list.findIndex(s => s.id === overId);
      // arrayMove would take -1 for the last section.
      return from < 0 || to < 0 ? prev : arrayMove(list, from, to);
    });

  const onVariantChange = (sectionId: string, variant: string) =>
    setSections(prev => prev.map(s => (s.id === sectionId ? { ...s, variant } as Section : s)));

  // PageRenderer has asked the user before it calls this.
  const onRemoveSection = (sectionId: string) => setSections(prev => prev.filter(s => s.id !== sectionId));

  const onAddSection = (afterSectionId: string | null, type: SectionType, variant: string) => {
    // Built here, not in the updater, and with an anchor that no section has, the post the preview shows included.
    const added = {
      id: newId(),
      type,
      variant,
      visible: true,
      anchor: uniqueAnchor(type, content.map(s => s.anchor)),
      content: definitionOf(type)!.defaultContent(variant as any),
    } as Section;
    setSections(prev => {
      const list = afterSectionId === null ? prev : withPostFor(prev, afterSectionId);
      const previous = list.findIndex(s => s.id === afterSectionId);
      if (afterSectionId !== null && previous < 0) return prev;
      // At the start (`null`): before the first section that is not a header, so that a stored header stays first.
      const first = list.findIndex(s => s.type !== 'header');
      const at = afterSectionId !== null ? previous + 1 : first < 0 ? list.length : first;
      return [...list.slice(0, at), added, ...list.slice(at)];
    });
  };

  const onDuplicateSection = (sectionId: string) =>
    setSections(prev => {
      const list = withPostFor(prev, sectionId);
      const at = list.findIndex(s => s.id === sectionId);
      // A throw in here would surface while the editor renders, and take the unsaved edits with it.
      if (at < 0) return prev;
      const copy = duplicateSection(list[at], list.map(s => s.anchor));
      return [...list.slice(0, at + 1), copy, ...list.slice(at + 1)];
    });

  const draft = () => {
    // PageEditor has no UI for translations yet: a save must send the existing revision's translationsSnapshot back unchanged,
    // never null, which would wipe it, exactly as a null `seo` used to (see PageEditor.seo.test.tsx).
    const src = page?.draft ?? page?.published ?? source.current;
    return { expectedVersion: page?.version ?? 0, ...fields, translationsSnapshot: src ? src.translationsSnapshot : null };
  };

  // An edit conflict is a 409 with the page at another version. At the version that was sent, it is a rule of the server
  // (address taken, nothing to publish): forcing would be refused again, so its reason is shown.
  const handleConflict = (err: any, sentVersion: number, action: Action) => {
    const server = err?.status === 409 ? err.payload?.data : null;
    if (server && server.version !== sentVersion) {
      setConflict({ server, action });
    } else {
      setError(err?.message ?? 'Unbekannter Fehler');
    }
  };

  const saveDraft = async (overrideVersion?: number, action: Action = 'save') => {
    setSaving(true); setError('');
    const body = { ...draft(), ...(overrideVersion !== undefined ? { expectedVersion: overrideVersion } : {}) };
    try {
      if (isNew) {
        const res: any = await api.pageCreate(token, { ...body, expectedVersion: undefined });
        setPage(res.data);
        populateForm(res.data);
        created.current = res.data.id;
        navigate(`/admin/pages/${res.data.id}`, { replace: true });
        notify('Seite erstellt');
      } else {
        const res: any = await api.pageSaveDraft(token, Number(id), body);
        // What was sent, not what the form holds by now: a change made while the request ran stays unsaved.
        saved.current = JSON.stringify(fields);
        setPage(res.data);
        notify('Entwurf gespeichert');
        return res.data;
      }
    } catch (err: any) {
      handleConflict(err, body.expectedVersion, action);
    } finally {
      setSaving(false);
    }
  };

  const publish = async (overrideVersion?: number) => {
    if (!page) return;
    // Publishing takes the saved draft and saves nothing (spec §1.3): with changes it lacks, it would report success for old texts.
    if (JSON.stringify(fields) !== saved.current) {
      // Gone and back, so a second refusal is a new alert, which a screen reader says again.
      flushSync(() => setError(''));
      setError('Bitte zuerst den Entwurf speichern: Es gibt ungespeicherte Änderungen.');
      return;
    }
    const version = overrideVersion ?? page.version;
    setSaving(true); setError('');
    try {
      const res: any = await api.pagePublish(token, page.id, version);
      setPage(res.data);
      notify('Seite veröffentlicht');
    } catch (err: any) {
      handleConflict(err, version, 'publish');
    } finally {
      setSaving(false);
    }
  };

  const unpublish = async (overrideVersion?: number) => {
    if (!page) return;
    const version = overrideVersion ?? page.version;
    setSaving(true); setError('');
    try {
      const res: any = await api.pageUnpublish(token, page.id, version);
      setPage(res.data);
      notify('Veröffentlichung zurückgezogen');
    } catch (err: any) {
      handleConflict(err, version, 'unpublish');
    } finally {
      setSaving(false);
    }
  };

  const discardDraft = async (overrideVersion?: number) => {
    if (!page || !window.confirm('Entwurf wirklich verwerfen?')) return;
    const version = overrideVersion ?? page.version;
    setSaving(true); setError('');
    try {
      const res: any = await api.pageDiscardDraft(token, page.id, version);
      setPage(res.data);
      populateForm(res.data);
      notify('Entwurf verworfen');
    } catch (err: any) {
      handleConflict(err, version, 'discard');
    } finally {
      setSaving(false);
    }
  };

  const restore = async (revisionId: number) => {
    const lost = unsaved() ? ' Die ungespeicherten Änderungen werden dabei verworfen.' : '';
    if (!page || !window.confirm(`Diese Revision als Entwurf wiederherstellen?${lost}`)) return;
    setSaving(true); setError('');
    try {
      const res: any = await api.pageRestore(token, page.id, revisionId, page.version);
      setPage(res.data);
      populateForm(res.data);
      const revRes: any = await api.pageRevisions(token, page.id);
      setRevisions(revRes.data ?? []);
      notify('Revision wiederhergestellt');
    } catch (err: any) {
      setError(err?.message ?? 'Fehler');
    } finally {
      setSaving(false);
    }
  };

  const resolveConflict = async (keepServer: boolean) => {
    const { server, action } = conflict!;
    setConflict(null);
    if (keepServer) {
      setPage(server);
      populateForm(server);
      return;
    }
    // Forcing repeats the action at the server's version, so the backend accepts it. Discarding has nothing to write first.
    if (action === 'discard') {
      discardDraft(server.version);
      return;
    }
    // The others save the form before: publishing takes the saved draft, and unpublishing must not leave someone else's
    // draft under a form that counts as saved.
    const mine = await saveDraft(server.version, action);
    if (mine && action === 'publish') publish(mine.version);
    if (mine && action === 'unpublish') unpublish(mine.version);
  };

  const preview = () => {
    const target = slug || (page?.draft?.slug ?? page?.published?.slug);
    if (target) window.open(safeHref(`/${target}?preview=true`) ?? '', '_blank', 'noopener');
  };

  if (loading) return <AdminLayout beforeLogout={beforeLogout}><div className="pe-loading">Laden…</div></AdminLayout>;

  const state = page?.state;
  const canPublish = state === 'DRAFT' || state === 'PUBLISHED_WITH_DRAFT';
  const canUnpublish = state === 'PUBLISHED' || state === 'PUBLISHED_WITH_DRAFT';
  const canDiscard = state === 'DRAFT' || state === 'PUBLISHED_WITH_DRAFT';
  // The site's header and footer are drawn outside the page body, from the branding settings (spec §1.6), and the header's links
  // navigate. `sections` keeps them, so a save never removes them.
  const shownSections = content.filter(s => s.type !== 'header' && s.type !== 'footer');

  return (
    <AdminLayout beforeLogout={beforeLogout}>
      <div className="pe-page">
        {conflict && (
          <ConflictDialog
            serverPage={conflict.server}
            onKeepServer={() => resolveConflict(true)}
            onOverwrite={() => resolveConflict(false)}
          />
        )}

        <div className="pe-topbar">
          <button className="pe-back" onClick={() => navigate('/admin/pages')}>
            <i className="fas fa-arrow-left" /> Alle Seiten
          </button>
          <div className="pe-topbar-right">
            {state && (
              <span className={`pe-state-badge pe-state--${state.toLowerCase().replace('_', '-')}`}>
                {STATE_LABEL[state]}
              </span>
            )}
            {page && (
              <button className="pe-btn pe-btn--ghost" onClick={preview} title="Vorschau öffnen">
                <i className="fas fa-external-link-alt" /> Vorschau
              </button>
            )}
          </div>
        </div>

        <h1 className="pe-title">{isNew ? 'Neue Seite' : (title || 'Seite bearbeiten')}</h1>

        <div className="pe-notices">
          {error && <div className="pe-error" role="alert">{error} <button aria-label="Meldung schließen" onClick={() => setError('')}>×</button></div>}
          {/* The status line is always there: what is put into it is said. */}
          <div role="status">{message && <div className="pe-message">{message}</div>}</div>
        </div>

        <div className="pe-layout">
          <div className="pe-main">
            <section className="pe-card">
              <h2>Metadaten</h2>
              <label className="pe-label">
                Titel
                <input className="pe-input" value={title} onChange={e => handleTitleChange(e.target.value)} placeholder="Seitentitel" />
              </label>
              <label className="pe-label">
                Slug
                <div className="pe-slug-row">
                  <span className="pe-slug-prefix">/</span>
                  <input
                    className="pe-input"
                    value={slug}
                    onChange={e => { setSlugTouched(true); setSlug(slugify(e.target.value)); }}
                    placeholder="seiten-slug"
                  />
                </div>
              </label>
              <label className="pe-label">
                Typ
                <select className="pe-select" value={pageType} onChange={e => setPageType(e.target.value as PageType)}>
                  <option value="STANDARD">Standard</option>
                  <option value="BLOG_POST">Blog-Beitrag</option>
                  <option value="BLOG_INDEX">Blog-Index</option>
                </select>
              </label>
              <div className="pe-checks">
                <label className="pe-check">
                  <input type="checkbox" checked={home} onChange={e => setHome(e.target.checked)} />
                  Startseite
                </label>
                <label className="pe-check">
                  <input type="checkbox" checked={navVisible} onChange={e => setNavVisible(e.target.checked)} />
                  In Navigation sichtbar
                </label>
              </div>
              <label className="pe-label pe-label--narrow">
                Nav-Reihenfolge
                <input className="pe-input" type="number" value={navOrder} onChange={e => setNavOrder(Number(e.target.value))} min={0} />
              </label>
            </section>

            {pageType === 'BLOG_POST' && (
              <section className="pe-card">
                <h2>Beitragsdaten</h2>
                <label className="pe-label">
                  Auszug
                  <textarea className="pe-input" value={blogPost.excerpt} onChange={e => setBlogPost(b => ({ ...b, excerpt: e.target.value }))} rows={2} />
                </label>
                <label className="pe-label">
                  Bild (URL)
                  <input className="pe-input" value={blogPost.image} onChange={e => setBlogPost(b => ({ ...b, image: e.target.value }))} placeholder="https://…" />
                </label>
                <label className="pe-label">
                  Tags
                  <input className="pe-input" value={blogPost.tags} onChange={e => setBlogPost(b => ({ ...b, tags: e.target.value }))} placeholder="kommagetrennt" />
                </label>
              </section>
            )}

            <section className="pe-card">
              <h2>Inhalt</h2>
              <PageRenderer
                mode="preview"
                editable
                page={{ slug, title, type: pageType, sections: shownSections }}
                onSectionsChange={onSectionsChange}
                onReorder={onReorder}
                onVariantChange={onVariantChange}
                onRemoveSection={onRemoveSection}
                onDuplicateSection={onDuplicateSection}
                onAddSection={onAddSection}
              />
            </section>

            <section className="pe-card">
              <h2>SEO</h2>
              <label className="pe-label">
                SEO-Titel
                <input className="pe-input" value={seo.title} onChange={e => setSeo(s => ({ ...s, title: e.target.value }))} placeholder={title || 'Seitentitel wird verwendet'} />
              </label>
              <label className="pe-label">
                Meta-Beschreibung
                <textarea className="pe-input" value={seo.description} onChange={e => setSeo(s => ({ ...s, description: e.target.value }))} rows={2} />
              </label>
              <label className="pe-label">
                Keywords
                <input className="pe-input" value={seo.keywords} onChange={e => setSeo(s => ({ ...s, keywords: e.target.value }))} placeholder="kommagetrennt" />
              </label>
              <label className="pe-label">
                Canonical-URL
                <input className="pe-input" value={seo.canonicalUrl} onChange={e => setSeo(s => ({ ...s, canonicalUrl: e.target.value }))} placeholder="Automatisch aus Website-URL + Slug" />
              </label>
              <label className="pe-label">
                Open-Graph-Titel
                <input className="pe-input" value={seo.ogTitle} onChange={e => setSeo(s => ({ ...s, ogTitle: e.target.value }))} placeholder={seo.title || title || 'SEO-Titel wird verwendet'} />
              </label>
              <label className="pe-label">
                Open-Graph-Beschreibung
                <textarea className="pe-input" value={seo.ogDescription} onChange={e => setSeo(s => ({ ...s, ogDescription: e.target.value }))} rows={2} placeholder={seo.description || 'Meta-Beschreibung wird verwendet'} />
              </label>
              <label className="pe-label">
                Open-Graph-Bild (URL)
                <input className="pe-input" value={seo.ogImage} onChange={e => setSeo(s => ({ ...s, ogImage: e.target.value }))} placeholder="https://…" />
              </label>
              <div className="pe-checks">
                <label className="pe-check">
                  <input type="checkbox" checked={seo.robotsIndex} onChange={e => setSeo(s => ({ ...s, robotsIndex: e.target.checked }))} />
                  Von Suchmaschinen indexieren lassen
                </label>
              </div>
            </section>

            {page && (
              <section className="pe-card">
                <div className="pe-revisions-head">
                  <h2>Revisionshistorie</h2>
                  <button className="pe-btn pe-btn--ghost pe-btn--sm" onClick={() => setShowRevisions(v => !v)}>
                    {showRevisions ? 'Ausblenden' : 'Anzeigen'}
                  </button>
                </div>
                {showRevisions && (
                  revisions.length === 0
                    ? <p className="pe-muted">Keine Revisionen vorhanden.</p>
                    : <ul className="pe-revisions">
                        {revisions.map(rev => (
                          <li key={rev.id} className="pe-revision">
                            <div>
                              <strong>{rev.title}</strong>
                              <span className="pe-muted"> /{rev.slug}</span>
                            </div>
                            <div className="pe-revision-meta">
                              <span className="pe-muted">{new Date(rev.createdAt).toLocaleString('de-DE')}</span>
                              <button
                                className="pe-btn pe-btn--ghost pe-btn--sm"
                                onClick={() => restore(rev.id)}
                                disabled={saving}
                              >
                                Wiederherstellen
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                )}
              </section>
            )}
          </div>

          <div className="pe-sidebar">
            <section className="pe-card pe-actions">
              <h2>Aktionen</h2>
              <button className="pe-btn pe-btn--primary pe-btn--full" onClick={() => saveDraft()} disabled={saving}>
                <i className="fas fa-save" /> Entwurf speichern
              </button>
              {canPublish && (
                <button className="pe-btn pe-btn--success pe-btn--full" onClick={() => publish()} disabled={saving}>
                  <i className="fas fa-globe" /> Veröffentlichen
                </button>
              )}
              {canUnpublish && (
                <button className="pe-btn pe-btn--secondary pe-btn--full" onClick={() => unpublish()} disabled={saving}>
                  <i className="fas fa-eye-slash" /> Veröffentlichung zurückziehen
                </button>
              )}
              {canDiscard && (
                <button className="pe-btn pe-btn--danger pe-btn--full" onClick={() => discardDraft()} disabled={saving}>
                  <i className="fas fa-trash-alt" /> Entwurf verwerfen
                </button>
              )}
            </section>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default PageEditor;
