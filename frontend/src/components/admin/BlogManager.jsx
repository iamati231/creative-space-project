import React, { useEffect, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { slugify } from '../../utils/slug';

const emptyPost = { title: '', excerpt: '', image: '', author: '', date: '' };

function BlogManager() {
  const { token } = useAuth();
  const [posts, setPosts] = useState([]);
  const [editingIndex, setEditingIndex] = useState(null);
  const [draft, setDraft] = useState(emptyPost);
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadPosts();
  }, []);

  const loadPosts = async () => {
    const response = await api.getSettingsByCategory(token, 'CONTENT');
    const setting = response?.data?.find((s) => s.key === 'content.blog.posts');
    if (setting?.value) {
      try {
        setPosts(JSON.parse(setting.value));
      } catch {
        setPosts([]);
      }
    }
  };

  const savePosts = async (nextPosts) => {
    await api.updateSetting(token, 'content.blog.posts', JSON.stringify(nextPosts));
    setPosts(nextPosts);
    setMessage('✅ Blog gespeichert');
    setTimeout(() => setMessage(''), 2000);
  };

  const startCreate = () => {
    setEditingIndex(-1);
    setDraft({ ...emptyPost, date: new Date().toISOString().slice(0, 10) });
  };

  const startEdit = (index) => {
    setEditingIndex(index);
    setDraft(posts[index]);
  };

  const saveDraft = async () => {
    if (!draft.title.trim()) {
      setMessage('❌ Titel ist erforderlich');
      return;
    }
    const next = [...posts];
    if (editingIndex === -1) next.unshift(draft);
    else next[editingIndex] = draft;
    await savePosts(next);
    setEditingIndex(null);
    setDraft(emptyPost);
  };

  const removePost = async (index) => {
    const next = posts.filter((_, i) => i !== index);
    await savePosts(next);
  };

  return (
    <AdminLayout>
      <div className="content-editor-page">
        <h1>Blog-Verwaltung</h1>
        <p className="page-subtitle">Beiträge erstellen, bearbeiten und löschen.</p>
        {message && <div className="save-message">{message}</div>}

        <button className="btn-save" onClick={startCreate}><i className="fas fa-plus"></i> Neuer Beitrag</button>

        {editingIndex !== null && (
          <div className="content-section" style={{ marginTop: '1rem' }}>
            <h2>{editingIndex === -1 ? 'Neuer Beitrag' : 'Beitrag bearbeiten'}</h2>
            <div className="content-items">
              {Object.keys(emptyPost).map((field) => (
                <div className="form-group" key={field}>
                  <label>{field}</label>
                  <input value={draft[field] || ''} onChange={(e) => setDraft((p) => ({ ...p, [field]: e.target.value }))} />
                </div>
              ))}
              <div className="editor-actions">
                <button className="btn-save" onClick={saveDraft}>Speichern</button>
                <button className="btn-cancel" onClick={() => setEditingIndex(null)}>Abbrechen</button>
              </div>
            </div>
          </div>
        )}

        <div className="content-section" style={{ marginTop: '1rem' }}>
          <h2>Beiträge</h2>
          {posts.map((post, index) => (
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

export default BlogManager;
