// Im Dev-Modus proxied CRA (via package.json "proxy") zu http://localhost:8080.
// Im Docker läuft nginx und proxied /api/ zum Backend-Container.
const API_BASE = '/api';

const api = {
  submitContact: async (formData) => {
    const response = await fetch(`${API_BASE}/contact`, {
      method: 'POST',
      body: formData, // multipart/form-data – kein Content-Type-Header setzen
    });

    if (!response.ok) {
      throw new Error('Server-Fehler: ' + response.status);
    }

    return response.json();
  },

  fetchContent: async () => {
    const response = await fetch(`${API_BASE}/public/content`);
    if (!response.ok) {
      throw new Error('Content konnte nicht geladen werden: ' + response.status);
    }
    return response.json();
  },

  fetchUiSettings: async () => {
    const response = await fetch(`${API_BASE}/public/settings/ui`);
    if (!response.ok) {
      throw new Error('UI-Settings konnten nicht geladen werden: ' + response.status);
    }
    return response.json();
  },

  // ── Admin API ──────────────────────────────────────────────────────────────

  login: async (username, password) => {
    const response = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Login fehlgeschlagen' }));
      throw new Error(error.message || 'Login fehlgeschlagen');
    }
    return response.json();
  },

  // Admin: Settings abrufen
  getAdminSettings: async (token) => {
    const response = await fetch(`${API_BASE}/admin/settings`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('Unauthorized');
    return response.json();
  },

  // Admin: Settings nach Kategorie
  getSettingsByCategory: async (token, category) => {
    const response = await fetch(`${API_BASE}/admin/settings/category/${category}`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('Unauthorized');
    return response.json();
  },

  // Admin: Setting aktualisieren
  updateSetting: async (token, key, value) => {
    const response = await fetch(`${API_BASE}/admin/settings/${key}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ value }),
    });
    if (!response.ok) throw new Error('Update fehlgeschlagen');
    return response.json();
  },

  // Admin: Asset hochladen
  uploadAsset: async (token, file, type) => {
    const formData = new FormData();
    formData.append('file', file);
    if (type) formData.append('type', type);

    const response = await fetch(`${API_BASE}/admin/assets/upload`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData,
    });
    if (!response.ok) throw new Error('Upload fehlgeschlagen');
    return response.json();
  },
};

export default api;
