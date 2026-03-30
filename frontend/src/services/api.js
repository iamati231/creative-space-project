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
};

export default api;
