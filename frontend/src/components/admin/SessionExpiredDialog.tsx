import React, { useLayoutEffect, useRef } from 'react';
import LoginForm from './LoginForm';

/**
 * Over the screen whose login has run out: logging in again here keeps what is typed, going to the login page threw it away (#141).
 */
const SessionExpiredDialog: React.FC<{ onToken: (token: string) => void; onLogout: () => void }> = ({ onToken, onLogout }) => {
  const ref = useRef<HTMLDialogElement>(null);
  // Modal: the screen behind is out of reach and the focus moves in; closing gives it back.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="admin-relogin"
      aria-labelledby="admin-relogin-title"
      // There is nothing to close it to. The key too: without it Chrome closes the dialog at the second Escape.
      onCancel={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === 'Escape') e.preventDefault(); }}
    >
      <div className="admin-login-page">
        <div className="login-card" data-theme="light">
          <h1 id="admin-relogin-title">Anmeldung abgelaufen</h1>
          <p className="login-subtitle">Melde dich neu an. Deine Eingaben bleiben erhalten.</p>

          <LoginForm onToken={onToken} />

          <button type="button" className="admin-relogin-logout" onClick={onLogout}>Abmelden</button>
          <p className="login-subtitle admin-relogin-note">Beim Abmelden geht Ungespeichertes verloren.</p>
        </div>
      </div>
    </dialog>
  );
};

export default SessionExpiredDialog;
