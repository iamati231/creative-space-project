import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const ProtectedRoute: React.FC = () => {
  const { isAuthenticated, loading } = useAuth() as any;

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

  return isAuthenticated() ? <Outlet /> : <Navigate to="/admin/login" replace />;
};

export default ProtectedRoute;
