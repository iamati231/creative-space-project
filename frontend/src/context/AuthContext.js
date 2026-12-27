import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import api from '../services/api';

const AuthContext = createContext({
  token: null,
  login: () => {},
  logout: () => {},
  renew: () => {},
  expired: false,
  isAuthenticated: () => false,
  loading: true,
});

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  // The login has run out and is being asked for again. `renewal` is what the refused requests wait on meanwhile.
  const [expired, setExpired] = useState(false);
  const renewal = useRef(null);

  useEffect(() => {
    // Token aus localStorage laden
    const savedToken = localStorage.getItem('admin_token');
    if (savedToken) {
      setToken(savedToken);
    }
    setLoading(false);
  }, []);

  const endRenewal = () => {
    setExpired(false);
    renewal.current?.done();
    renewal.current = null;
  };

  const login = (newToken) => {
    api.setRenewedToken(null);
    setToken(newToken);
    localStorage.setItem('admin_token', newToken);
    endRenewal();
  };

  const logout = () => {
    api.setRenewedToken(null);
    setToken(null);
    localStorage.removeItem('admin_token');
    endRenewal();
  };

  // Logging in again in place: `token` stays as it is, or the screens would load again over what is not saved.
  const renew = (newToken) => {
    api.setRenewedToken(newToken);
    localStorage.setItem('admin_token', newToken);
    endRenewal();
  };

  const isAuthenticated = () => !!token;

  useEffect(() => {
    // api.js ist ein reines JS-Modul ohne Zugriff auf den React-Context: es meldet ein
    // abgelaufenes/ungültiges JWT (401) über diesen Callback, den wir hier registrieren.
    api.setUnauthorizedHandler(() => {
      if (window.location.pathname === '/admin/login') return undefined;
      if (!renewal.current) {
        let done;
        const promise = new Promise((resolve) => { done = resolve; });
        renewal.current = { promise, done };
        setExpired(true);
      }
      return renewal.current.promise;
    });
  }, []);

  return (
    <AuthContext.Provider value={{ token, login, logout, renew, expired, isAuthenticated, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
