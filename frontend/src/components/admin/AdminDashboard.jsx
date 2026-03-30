import React from 'react';
import AdminLayout from './AdminLayout';
import './AdminDashboard.css';

function AdminDashboard() {
  return (
    <AdminLayout>
      <div className="dashboard-page">
        <h1>Dashboard</h1>
        <p className="page-subtitle">Willkommen im Admin-Bereich</p>

        <div className="dashboard-grid">
          <div className="dashboard-card">
            <div className="card-icon" style={{ background: '#6366f1' }}>
              <i className="fas fa-palette"></i>
            </div>
            <div className="card-content">
              <h3>Branding</h3>
              <p>Logo, Farben und Design-Einstellungen</p>
            </div>
          </div>

          <div className="dashboard-card">
            <div className="card-icon" style={{ background: '#8b5cf6' }}>
              <i className="fas fa-file-alt"></i>
            </div>
            <div className="card-content">
              <h3>Content</h3>
              <p>Texte und Inhalte bearbeiten</p>
            </div>
          </div>

          <div className="dashboard-card">
            <div className="card-icon" style={{ background: '#ec4899' }}>
              <i className="fas fa-cog"></i>
            </div>
            <div className="card-content">
              <h3>Einstellungen</h3>
              <p>System- und Kontakt-Einstellungen</p>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default AdminDashboard;
