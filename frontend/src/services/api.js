// API-Konfiguration
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

const api = {
  // Kontakt-Form absenden
submitContact: async (data) => {
    try {
      // data ist bereits FormData (von Contact.jsx)
      const response = await fetch(`${API_URL}/contact`, {
        method: 'POST',
        // KEIN Content-Type Header! Browser setzt multipart automatisch
        body: data,
      });

      if (!response.ok) {
        throw new Error('Server-Fehler: ' + response.status);
      }

      return await response.json();
    } catch (error) {
      throw new Error('Backend nicht erreichbar: ' + error.message);
    }
  },
};

export default api;