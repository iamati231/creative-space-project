import React, { useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import './AdminLogin.css';

/** Name and password, sent to the server: for the login page and for the dialog over a screen whose login has run out. */
const LoginForm: React.FC<{ onToken: (token: string) => void }> = ({ onToken }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Back to the password after a refused attempt: the fields were disabled meanwhile, which drops the focus.
  useEffect(() => {
    if (!error || loading) return;
    passwordRef.current?.focus();
    passwordRef.current?.select();
  }, [error, loading]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await api.login(username, password) as any;
      if (response.success && response.data && response.data.token) {
        onToken(response.data.token);
      } else {
        setError('Login fehlgeschlagen');
      }
    } catch (err: any) {
      setError(err.message || 'Login fehlgeschlagen');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {error && <div className="error-message" role="alert">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="username">Benutzername</label>
          <input
            type="text"
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            disabled={loading}
            data-testid="admin-username-input"
          />
        </div>

        <div className="form-group">
          <label htmlFor="password">Passwort</label>
          <input
            type="password"
            id="password"
            ref={passwordRef}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            disabled={loading}
            data-testid="admin-password-input"
          />
        </div>

        <button
          type="submit"
          className="btn-primary"
          disabled={loading}
          data-testid="admin-login-submit"
        >
          {loading ? 'Anmelden...' : 'Anmelden'}
        </button>
      </form>
    </>
  );
};

export default LoginForm;
