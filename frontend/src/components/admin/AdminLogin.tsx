import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import LoginForm from './LoginForm';
import './AdminLogin.css';

const AdminLogin: React.FC = () => {
  const { login } = useAuth() as any;
  const navigate = useNavigate();

  return (
    <div className="admin-login-page">
      <div className="login-container">
        {/* The card is white in both colour schemes: without the light theme's colours its field names are white too. */}
        <div className="login-card" data-theme="light">
          <h1>Admin Login</h1>
          <p className="login-subtitle">CreativeSpace Backend</p>

          <LoginForm onToken={(token) => { login(token); navigate('/admin/dashboard'); }} />
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
