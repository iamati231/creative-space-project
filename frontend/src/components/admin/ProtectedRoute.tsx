import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import SessionExpiredDialog from './SessionExpiredDialog';

const ProtectedRoute: React.FC = () => {
  const { isAuthenticated, loading, expired, renew, logout } = useAuth() as any;

  if (loading) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        Laden...
      </div>
    );
  }

  if (!isAuthenticated()) return <Navigate to="/admin/login" replace />;

  // The screen stays mounted under the dialog: what is typed there is not saved anywhere else.
  return (
    <>
      <Outlet />
      {expired && <SessionExpiredDialog onToken={renew} onLogout={logout} />}
    </>
  );
};

export default ProtectedRoute;
