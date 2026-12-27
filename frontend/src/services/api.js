// Im Dev-Modus proxied CRA via src/setupProxy.js nach http://localhost:8080.
// Im Docker übernimmt nginx das Proxying von /api/ zum Backend-Container.
const API_BASE = '/api';

/**
 * @typedef {Object} ApiResult
 * @property {boolean} [success]
 * @property {string} [message]
 * @property {any} [data]
 */

const authHeaders = (token, extras = {}) => ({
  'Authorization': `Bearer ${token}`,
  ...extras,
});

// Von AuthContext beim Mount gesetzt (siehe api.setUnauthorizedHandler unten).
// Meldet ein abgelaufenes/ungültiges JWT (401); sein Ergebnis wird abgewartet: die Anmeldung im Dialog.
let onUnauthorized = null;

// Das Token aus dieser erneuten Anmeldung. Die Seiten behalten das, mit dem sie geöffnet wurden: ein neues würde sie
// neu laden lassen, über das noch nicht Gespeicherte.
let renewedToken = null;

const withRenewedToken = (options) => (renewedToken
  ? { ...options, headers: { ...options.headers, Authorization: `Bearer ${renewedToken}` } }
  : options);

// Dünner fetch-Wrapper für authentifizierte Admin-Requests: jede Response wird auf 401 geprüft, bevor der Aufrufer sie
// auswertet. Nach der erneuten Anmeldung geht die abgewiesene Anfrage noch einmal raus; ohne sie bleibt es bei der 401.
const apiFetch = async (url, options) => {
  const sentWith = renewedToken;
  let response = await fetch(url, withRenewedToken(options));
  if (response.status === 401 && onUnauthorized) {
    // Wurde angemeldet, während die Anfrage unterwegs war, fragt sie nicht noch einmal.
    if (renewedToken === sentWith) await onUnauthorized();
    if (renewedToken && renewedToken !== sentWith) response = await fetch(url, withRenewedToken(options));
  }
  return response;
};

// Liest eine 429-Antwort aus: Server-Message (bereits nutzerfreundlich) plus, falls vom Backend
// gesetzt, der Retry-After-Hinweis in Sekunden (siehe RateLimitFilter).
const rateLimitMessage = (response, body) => {
  const retryAfter = parseInt(response.headers.get('Retry-After'), 10);
  const base = body?.message ?? 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.';
  return Number.isFinite(retryAfter) && retryAfter > 0 ? `${base} (${retryAfter}s)` : base;
};

const api = {
  submitContact: async (formData) => {
    const response = await fetch(`${API_BASE}/contact`, {
      method: 'POST',
      body: formData, // multipart/form-data – kein Content-Type-Header setzen
    });

    if (!response.ok) {
      if (response.status === 429) {
        const body = await response.json().catch(() => null);
        const err = new Error(rateLimitMessage(response, body));
        // Server resolves the message from Accept-Language (de/en/tr) → language unknown.
        // No body.message → German frontend fallback → lang is 'de'.
        err.errorLang = body?.message ? '' : 'de';
        throw err;
      }
      const err = new Error('Server-Fehler: ' + response.status);
      err.errorLang = 'de';
      throw err;
    }

    return response.json();
  },

  fetchContent: async (lang = 'de') => {
    const response = await fetch(`${API_BASE}/public/content?lang=${lang}`);
    if (!response.ok) {
      if (response.status === 429) {
        throw new Error(rateLimitMessage(response, await response.json().catch(() => null)));
      }
      throw new Error('Content konnte nicht geladen werden: ' + response.status);
    }
    return response.json();
  },

  // Eine veröffentlichte Seite (nur sie ist öffentlich lesbar). null: es gibt sie nicht oder sie ist nicht veröffentlicht -
  // die Antwort unterscheidet beides absichtlich nicht.
  fetchPage: async (slug) => {
    const response = await fetch(`${API_BASE}/pages/${encodeURIComponent(slug)}`);
    if (response.status === 404) return null;
    if (!response.ok) {
      if (response.status === 429) {
        throw new Error(rateLimitMessage(response, await response.json().catch(() => null)));
      }
      throw new Error('Seite konnte nicht geladen werden: ' + response.status);
    }
    return (await response.json()).data;
  },

  fetchBranding: async () => {
    const response = await fetch(`${API_BASE}/public/branding`);
    if (!response.ok) {
      if (response.status === 429) {
        throw new Error(rateLimitMessage(response, await response.json().catch(() => null)));
      }
      throw new Error('Branding konnte nicht geladen werden: ' + response.status);
    }
    return response.json();
  },

  fetchSettings: async () => {
    const response = await fetch(`${API_BASE}/public/settings`);
    if (!response.ok) {
      if (response.status === 429) {
        throw new Error(rateLimitMessage(response, await response.json().catch(() => null)));
      }
      throw new Error('Settings konnten nicht geladen werden: ' + response.status);
    }
    return response.json();
  },

  fetchUiSettings: async () => {
    const response = await fetch(`${API_BASE}/public/settings/ui`);
    if (!response.ok) {
      if (response.status === 429) {
        throw new Error(rateLimitMessage(response, await response.json().catch(() => null)));
      }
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
      const error = await response.json().catch(() => null);
      if (response.status === 429) {
        throw new Error(rateLimitMessage(response, error));
      }
      throw new Error(error?.message || 'Login fehlgeschlagen');
    }
    return response.json();
  },

  // Von AuthContext aufgerufen: registriert den Callback, der bei einem 401 (abgelaufenes/
  // ungültiges JWT) nach einer neuen Anmeldung fragt.
  setUnauthorizedHandler: (handler) => {
    onUnauthorized = handler;
  },

  // Von AuthContext: das Token der erneuten Anmeldung, null nach Login und Logout.
  setRenewedToken: (token) => {
    renewedToken = token;
  },

  // Admin: Audit-Log
  auditLogs: async (token) => {
    const response = await apiFetch(`${API_BASE}/admin/audit-logs`, { headers: authHeaders(token) });
    if (!response.ok) throw new Error('Audit Logs konnten nicht geladen werden');
    return response.json();
  },

  // Admin: Settings abrufen
  getAdminSettings: async (token) => {
    const response = await apiFetch(`${API_BASE}/admin/settings`, {
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Unauthorized');
    return response.json();
  },

  // Admin: Settings nach Kategorie
  getSettingsByCategory: async (token, category) => {
    const response = await apiFetch(`${API_BASE}/admin/settings/category/${category}`, {
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Unauthorized');
    return response.json();
  },

  // Admin: Setting aktualisieren
  updateSetting: async (token, key, value) => {
    const response = await apiFetch(`${API_BASE}/admin/settings/${key}`, {
      method: 'PUT',
      headers: {
        ...authHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ value }),
    });
    if (!response.ok) throw new Error('Update fehlgeschlagen');
    return response.json();
  },

  // Admin: mehrere Settings atomar speichern (alles oder nichts). `updates` ist
  // { [key]: { value, expectedVersion? } }. Bei einem Versionskonflikt (409) wird nichts
  // gespeichert; payload.message nennt den kollidierten Key.
  bulkUpdateSettings: async (token, updates) => {
    const response = await apiFetch(`${API_BASE}/admin/settings/bulk`, {
      method: 'PUT',
      headers: {
        ...authHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updates),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(payload?.message || 'Bulk-Update fehlgeschlagen');
    }
    return payload;
  },

  saveSettingDraft: async (token, key, value) => {
    const response = await apiFetch(`${API_BASE}/admin/settings/${key}/draft`, {
      method: 'POST',
      headers: {
        ...authHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ value }),
    });
    if (!response.ok) throw new Error('Draft speichern fehlgeschlagen');
    return response.json();
  },

  publishSettingDraft: async (token, key) => {
    const response = await apiFetch(`${API_BASE}/admin/settings/${key}/publish`, {
      method: 'POST',
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Draft veröffentlichen fehlgeschlagen');
    return response.json();
  },

  getSettingDraft: async (token, key) => {
    const response = await apiFetch(`${API_BASE}/admin/settings/${key}/draft`, {
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Draft laden fehlgeschlagen');
    return response.json();
  },

  // Admin: Asset hochladen
  uploadAsset: async (token, file, type) => {
    const formData = new FormData();
    formData.append('file', file);
    if (type) formData.append('type', type);

    const response = await apiFetch(`${API_BASE}/admin/assets/upload`, {
      method: 'POST',
      headers: authHeaders(token),
      body: formData,
    });
    if (!response.ok) throw new Error('Upload fehlgeschlagen');
    return response.json();
  },

  // Admin: Asset nach Typ löschen + Setting zurücksetzen
  deleteAssetByType: async (token, type) => {
    const response = await apiFetch(`${API_BASE}/admin/assets/by-type/${type}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Löschen fehlgeschlagen');
    return response.json();
  },

  listAssets: async (token) => {
    const response = await apiFetch(`${API_BASE}/admin/assets`, {
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Assets laden fehlgeschlagen');
    return response.json();
  },

  deleteAsset: async (token, filename) => {
    const response = await apiFetch(`${API_BASE}/admin/assets/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Asset löschen fehlgeschlagen');
    return response.json();
  },

  // ── Translations API ──────────────────────────────────────────────────────

  // Public: Get all languages
  getLanguages: async () => {
    const response = await fetch(`${API_BASE}/public/languages`);
    if (!response.ok) throw new Error('Fehler beim Laden der Sprachen');
    return response.json();
  },

  // Public: Get translations for a language
  getTranslationsForLanguage: async (langCode) => {
    const response = await fetch(`${API_BASE}/public/translations/${langCode}`);
    if (!response.ok) throw new Error('Fehler beim Laden der Übersetzungen');
    return response.json();
  },

  // Admin: Get all translations (grouped)
  getAllTranslations: async (token) => {
    const response = await apiFetch(`${API_BASE}/admin/translations`, {
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Unauthorized');
    return response.json();
  },

  // Admin: Save translation
  saveTranslation: async (token, data) => {
    const response = await apiFetch(`${API_BASE}/admin/translations`, {
      method: 'POST',
      headers: {
        ...authHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error('Fehler beim Speichern');
    return response.json();
  },

  // Admin: Delete translation
  deleteTranslation: async (token, key, langCode) => {
    const response = await apiFetch(`${API_BASE}/admin/translations/${key}/${langCode}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Fehler beim Löschen');
    return response.json();
  },

  // Admin: Contacts abrufen
  getAdminContacts: async (token) => {
    const response = await apiFetch(`${API_BASE}/admin/contacts`, {
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Unauthorized');
    return response.json();
  },

  // Admin: Contact als gelesen markieren
  markContactRead: async (token, id) => {
    const response = await apiFetch(`${API_BASE}/admin/contacts/${id}/read`, {
      method: 'PUT',
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Fehler');
    return response.json();
  },

  // Admin: Contact löschen
  deleteContact: async (token, id) => {
    const response = await apiFetch(`${API_BASE}/admin/contacts/${id}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Löschen fehlgeschlagen');
    return response.json();
  },

  // Admin: Contact-Anhang herunterladen (inkl. serverseitigem Scan)
  downloadContactAttachment: async (token, contactId, filename) => {
    const params = new URLSearchParams({ file: filename });
    const response = await apiFetch(`${API_BASE}/admin/contacts/${contactId}/attachments/download?${params.toString()}`, {
      headers: authHeaders(token),
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      if (response.status === 422) throw new Error('Datei wurde vom Virenscanner blockiert');
      throw new Error(errorText || 'Download fehlgeschlagen');
    }
    const blob = await response.blob();
    return { blob, filename };
  },

  // ── User Management API ───────────────────────────────────────────────────

  getUsers: async (token) => {
    const response = await apiFetch(`${API_BASE}/admin/users`, {
      headers: authHeaders(token),
    });
    if (!response.ok) throw new Error('Benutzer laden fehlgeschlagen');
    return response.json();
  },

  createUser: async (token, data) => {
    const response = await apiFetch(`${API_BASE}/admin/users`, {
      method: 'POST',
      headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Benutzer erstellen fehlgeschlagen' }));
      throw new Error(error.message || 'Benutzer erstellen fehlgeschlagen');
    }
    return response.json();
  },

  updateUser: async (token, id, data) => {
    const response = await apiFetch(`${API_BASE}/admin/users/${id}`, {
      method: 'PUT',
      headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Benutzer aktualisieren fehlgeschlagen' }));
      throw new Error(error.message || 'Benutzer aktualisieren fehlgeschlagen');
    }
    return response.json();
  },

  changeUserPassword: async (token, id, newPassword) => {
    const response = await apiFetch(`${API_BASE}/admin/users/${id}/password`, {
      method: 'PUT',
      headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Passwort ändern fehlgeschlagen' }));
      throw new Error(error.message || 'Passwort ändern fehlgeschlagen');
    }
    return response.json();
  },

  deleteUser: async (token, id) => {
    const response = await apiFetch(`${API_BASE}/admin/users/${id}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Benutzer löschen fehlgeschlagen' }));
      throw new Error(error.message || 'Benutzer löschen fehlgeschlagen');
    }
    return response.json();
  },

  // Admin: Pages
  pagesList: (token) =>
    apiFetch(`${API_BASE}/admin/pages`, { headers: authHeaders(token) }).then(r => r.json()),

  pageGet: (token, id) =>
    apiFetch(`${API_BASE}/admin/pages/${id}`, { headers: authHeaders(token) }).then(r => r.json()),

  pageRevisions: (token, id) =>
    apiFetch(`${API_BASE}/admin/pages/${id}/revisions`, { headers: authHeaders(token) }).then(r => r.json()),

  pageCreate: async (token, draft) => {
    const r = await apiFetch(`${API_BASE}/admin/pages`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(draft),
    });
    const payload = await r.json();
    if (!r.ok) throw Object.assign(new Error(payload?.message || 'Fehler'), { status: r.status, payload });
    return payload;
  },

  pageSaveDraft: async (token, id, draft) => {
    const r = await apiFetch(`${API_BASE}/admin/pages/${id}/draft`, {
      method: 'PUT',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(draft),
    });
    const payload = await r.json();
    if (!r.ok) throw Object.assign(new Error(payload?.message || 'Fehler'), { status: r.status, payload });
    return payload;
  },

  pagePublish: async (token, id, expectedVersion) => {
    const r = await apiFetch(`${API_BASE}/admin/pages/${id}/publish`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expectedVersion }),
    });
    const payload = await r.json();
    if (!r.ok) throw Object.assign(new Error(payload?.message || 'Fehler'), { status: r.status, payload });
    return payload;
  },

  pageUnpublish: async (token, id, expectedVersion) => {
    const r = await apiFetch(`${API_BASE}/admin/pages/${id}/unpublish`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expectedVersion }),
    });
    const payload = await r.json();
    if (!r.ok) throw Object.assign(new Error(payload?.message || 'Fehler'), { status: r.status, payload });
    return payload;
  },

  pageDiscardDraft: async (token, id, expectedVersion) => {
    const r = await apiFetch(`${API_BASE}/admin/pages/${id}/discard-draft`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expectedVersion }),
    });
    const payload = await r.json();
    if (!r.ok) throw Object.assign(new Error(payload?.message || 'Fehler'), { status: r.status, payload });
    return payload;
  },

  pageRestore: async (token, id, revisionId, expectedVersion) => {
    const r = await apiFetch(`${API_BASE}/admin/pages/${id}/revisions/${revisionId}/restore`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expectedVersion }),
    });
    const payload = await r.json();
    if (!r.ok) throw Object.assign(new Error(payload?.message || 'Fehler'), { status: r.status, payload });
    return payload;
  },

  // Admin: Auto-translate with DeepL
  autoTranslate: async (token, data) => {
    const response = await apiFetch(`${API_BASE}/admin/translations/auto-translate`, {
      method: 'POST',
      headers: {
        ...authHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = payload?.message || 'Auto-Übersetzung fehlgeschlagen';
      throw new Error(message);
    }
    return payload;
  },
};

export default api;
