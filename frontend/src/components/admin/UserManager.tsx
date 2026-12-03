import React, { useEffect, useState } from 'react';
import AdminLayout from './AdminLayout';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import './UserManager.css';

type User = {
  id: number;
  username: string;
  email: string;
  role: string;
  enabled: boolean;
  createdAt: string;
};

type CreateForm = { username: string; email: string; password: string; role: string };
type EditForm = { email: string; role: string; enabled: boolean };
type PwForm = { newPassword: string; confirm: string };

const EMPTY_CREATE: CreateForm = { username: '', email: '', password: '', role: 'ADMIN' };
const EMPTY_PW: PwForm = { newPassword: '', confirm: '' };

const UserManager: React.FC = () => {
  const { token } = useAuth() as any;
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE);
  const [createError, setCreateError] = useState('');

  const [editId, setEditId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ email: '', role: '', enabled: true });
  const [editError, setEditError] = useState('');

  const [pwId, setPwId] = useState<number | null>(null);
  const [pwForm, setPwForm] = useState<PwForm>(EMPTY_PW);
  const [pwError, setPwError] = useState('');

  const [deleteId, setDeleteId] = useState<number | null>(null);

  const loadUsers = async () => {
    try {
      const res = await api.getUsers(token);
      if (res.success) setUsers(res.data);
      else setError(res.message || 'Fehler beim Laden');
    } catch {
      setError('Verbindungsfehler');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadUsers(); }, []);

  const flash = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 3000);
  };

  // ── Create ───────────────────────────────────────────────────────────────

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (createForm.password.length < 8) {
      setCreateError('Passwort muss mindestens 8 Zeichen haben');
      return;
    }
    setSaving(true);
    try {
      const res = await api.createUser(token, createForm);
      setUsers((prev) => [...prev, res.data]);
      setShowCreate(false);
      setCreateForm(EMPTY_CREATE);
      flash('Benutzer erstellt');
    } catch (err: any) {
      setCreateError(err.message || 'Fehler beim Erstellen');
    } finally {
      setSaving(false);
    }
  };

  // ── Edit ─────────────────────────────────────────────────────────────────

  const openEdit = (user: User) => {
    setEditId(user.id);
    setEditForm({ email: user.email, role: user.role, enabled: user.enabled });
    setEditError('');
    setPwId(null);
    setDeleteId(null);
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    setSaving(true);
    try {
      const res = await api.updateUser(token, editId, editForm);
      setUsers((prev) => prev.map((u) => (u.id === editId ? res.data : u)));
      setEditId(null);
      flash('Benutzer aktualisiert');
    } catch (err: any) {
      setEditError(err.message || 'Fehler beim Aktualisieren');
    } finally {
      setSaving(false);
    }
  };

  // ── Password ──────────────────────────────────────────────────────────────

  const openPw = (id: number) => {
    setPwId(id);
    setPwForm(EMPTY_PW);
    setPwError('');
    setEditId(null);
    setDeleteId(null);
  };

  const handlePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (pwForm.newPassword.length < 8) {
      setPwError('Mindestens 8 Zeichen erforderlich');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirm) {
      setPwError('Passwörter stimmen nicht überein');
      return;
    }
    setSaving(true);
    try {
      await api.changeUserPassword(token, pwId, pwForm.newPassword);
      setPwId(null);
      flash('Passwort geändert');
    } catch (err: any) {
      setPwError(err.message || 'Fehler');
    } finally {
      setSaving(false);
    }
  };

  // ── Delete ────────────────────────────────────────────────────────────────

  const handleDelete = async (id: number) => {
    setSaving(true);
    try {
      await api.deleteUser(token, id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
      setDeleteId(null);
      flash('Benutzer gelöscht');
    } catch (err: any) {
      setError(err.message || 'Löschen fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <AdminLayout>
      <div className="settings-editor-container">
        <div className="settings-header">
          <div>
            <h2>Benutzerverwaltung</h2>
            <p className="settings-subtitle">Admin-Konten verwalten</p>
          </div>
          <button className="btn-primary" onClick={() => { setShowCreate(true); setEditId(null); setPwId(null); setDeleteId(null); }}>
            <i className="fas fa-user-plus" /> Neuer Benutzer
          </button>
        </div>

        {success && <div className="alert-success">{success}</div>}
        {error && <div className="alert-error">{error}</div>}

        {/* ── Create Form ── */}
        {showCreate && (
          <div className="settings-section">
            <h3 className="section-title">Neuer Benutzer</h3>
            <form onSubmit={handleCreate} className="user-form">
              <div className="form-row">
                <div className="form-group">
                  <label>Benutzername</label>
                  <input
                    className="setting-input"
                    value={createForm.username}
                    onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                    required
                    autoComplete="off"
                  />
                </div>
                <div className="form-group">
                  <label>E-Mail</label>
                  <input
                    type="email"
                    className="setting-input"
                    value={createForm.email}
                    onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Passwort</label>
                  <input
                    type="password"
                    className="setting-input"
                    value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                    required
                    autoComplete="new-password"
                  />
                </div>
                <div className="form-group">
                  <label>Rolle</label>
                  <select
                    className="setting-input"
                    value={createForm.role}
                    onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })}
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="USER">USER</option>
                  </select>
                </div>
              </div>
              {createError && <p className="field-error">{createError}</p>}
              <div className="form-actions">
                <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Erstellen…' : 'Erstellen'}</button>
                <button type="button" className="btn-secondary" onClick={() => { setShowCreate(false); setCreateError(''); }}>Abbrechen</button>
              </div>
            </form>
          </div>
        )}

        {/* ── User Table ── */}
        {loading ? (
          <p style={{ padding: '2rem', color: 'var(--text-muted)' }}>Lade Benutzer…</p>
        ) : (
          <div className="settings-section">
            <table className="user-table">
              <thead>
                <tr>
                  <th>Benutzername</th>
                  <th>E-Mail</th>
                  <th>Rolle</th>
                  <th>Status</th>
                  <th>Erstellt</th>
                  <th>Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <React.Fragment key={user.id}>
                    <tr className={!user.enabled ? 'user-row-disabled' : ''}>
                      <td><strong>{user.username}</strong></td>
                      <td>{user.email}</td>
                      <td>
                        <span className={`role-badge role-${user.role.toLowerCase()}`}>{user.role}</span>
                      </td>
                      <td>
                        <span className={`status-badge ${user.enabled ? 'status-active' : 'status-inactive'}`}>
                          {user.enabled ? 'Aktiv' : 'Inaktiv'}
                        </span>
                      </td>
                      <td>{new Date(user.createdAt).toLocaleDateString('de-DE')}</td>
                      <td className="user-actions">
                        <button className="btn-icon" title="Bearbeiten" onClick={() => openEdit(user)}>
                          <i className="fas fa-edit" />
                        </button>
                        <button className="btn-icon" title="Passwort ändern" onClick={() => openPw(user.id)}>
                          <i className="fas fa-key" />
                        </button>
                        <button
                          className="btn-icon btn-icon-danger"
                          title="Löschen"
                          onClick={() => { setDeleteId(user.id); setEditId(null); setPwId(null); }}
                        >
                          <i className="fas fa-trash" />
                        </button>
                      </td>
                    </tr>

                    {/* ── Inline Edit ── */}
                    {editId === user.id && (
                      <tr className="inline-form-row">
                        <td colSpan={6}>
                          <form onSubmit={handleEdit} className="user-form user-form-inline">
                            <div className="form-row">
                              <div className="form-group">
                                <label>E-Mail</label>
                                <input
                                  type="email"
                                  className="setting-input"
                                  value={editForm.email}
                                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                                  required
                                />
                              </div>
                              <div className="form-group">
                                <label>Rolle</label>
                                <select
                                  className="setting-input"
                                  value={editForm.role}
                                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                                >
                                  <option value="ADMIN">ADMIN</option>
                                  <option value="USER">USER</option>
                                </select>
                              </div>
                              <div className="form-group form-group-checkbox">
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={editForm.enabled}
                                    onChange={(e) => setEditForm({ ...editForm, enabled: e.target.checked })}
                                  />
                                  {' '}Aktiv
                                </label>
                              </div>
                            </div>
                            {editError && <p className="field-error">{editError}</p>}
                            <div className="form-actions">
                              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Speichern…' : 'Speichern'}</button>
                              <button type="button" className="btn-secondary" onClick={() => setEditId(null)}>Abbrechen</button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}

                    {/* ── Inline Password ── */}
                    {pwId === user.id && (
                      <tr className="inline-form-row">
                        <td colSpan={6}>
                          <form onSubmit={handlePw} className="user-form user-form-inline">
                            <div className="form-row">
                              <div className="form-group">
                                <label>Neues Passwort</label>
                                <input
                                  type="password"
                                  className="setting-input"
                                  value={pwForm.newPassword}
                                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                                  required
                                  autoComplete="new-password"
                                />
                              </div>
                              <div className="form-group">
                                <label>Bestätigen</label>
                                <input
                                  type="password"
                                  className="setting-input"
                                  value={pwForm.confirm}
                                  onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
                                  required
                                  autoComplete="new-password"
                                />
                              </div>
                            </div>
                            {pwError && <p className="field-error">{pwError}</p>}
                            <div className="form-actions">
                              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Wird geändert…' : 'Passwort ändern'}</button>
                              <button type="button" className="btn-secondary" onClick={() => setPwId(null)}>Abbrechen</button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}

                    {/* ── Delete Confirmation ── */}
                    {deleteId === user.id && (
                      <tr className="inline-form-row">
                        <td colSpan={6}>
                          <div className="delete-confirm">
                            <i className="fas fa-exclamation-triangle" />
                            {' '}Benutzer <strong>{user.username}</strong> wirklich löschen?
                            <button className="btn-danger" onClick={() => handleDelete(user.id)} disabled={saving}>{saving ? 'Wird gelöscht…' : 'Löschen'}</button>
                            <button className="btn-secondary" onClick={() => setDeleteId(null)}>Abbrechen</button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default UserManager;
