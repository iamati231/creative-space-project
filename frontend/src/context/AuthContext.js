import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext({
  token: null,
  login: () => {},
  logout: () => {},
  isAuthenticated: () => false,
  loading: true,
});

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Token aus localStorage laden
    const savedToken = localStorage.getItem('admin_token');
    if (savedToken) {
      setToken(savedToken);
    }
    setLoading(false);
  }, []);

  const login = (newToken) => {
    setToken(newToken);
    localStorage.setItem('admin_token', newToken);
  };

  const logout = () => {
    setToken(null);
    localStorage.removeItem('admin_token');
  };

  const isAuthenticated = () => !!token;

  useEffect(() => {
    // api.js ist ein reines JS-Modul ohne Zugriff auf den React-Context: es meldet ein
    // abgelaufenes/ungültiges JWT (401) über diesen Callback, den wir hier registrieren.
    api.setUnauthorizedHandler(() => {
      logout();
      if (window.location.pathname !== '/admin/login') {
        window.location.href = '/admin/login';
      }
    });
  }, []);

  return (
    <AuthContext.Provider value={{ token, login, logout, isAuthenticated, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
