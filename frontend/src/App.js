import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ContentProvider } from './context/ContentContext';
import { ThemeProvider } from './context/ThemeContext';
import { DocumentHead, SettingsProvider } from './context/SettingsContext';
import { AuthProvider } from './context/AuthContext';
import './i18n'; // i18n initialisieren
import AOS from 'aos';
import 'aos/dist/aos.css';
import { getAosConfig } from './utils/aosConfig';
import HomeRoute from './components/HomeRoute';
import PageRenderer from './components/PageRenderer';
import AdminLogin from './components/admin/AdminLogin';
import AdminDashboard from './components/admin/AdminDashboard';
import BrandingSettings from './components/admin/BrandingSettings';
import ContentEditor from './components/admin/ContentEditor';
import SettingsEditor from './components/admin/SettingsEditor';
import BlogManager from './components/admin/BlogManager';
import LivePreview from './components/admin/LivePreview';
import PageBuilder from './components/admin/PageBuilder';
import PagesManager from './components/admin/PagesManager';
import PageEditor from './components/admin/PageEditor';
import ContactInbox from './components/admin/ContactInbox';
import SeoSettings from './components/admin/SeoSettings';
import MediaLibrary from './components/admin/MediaLibrary';
import AuditLogViewer from './components/admin/AuditLogViewer';
import UserManager from './components/admin/UserManager';
import BlogDetailPage from './components/BlogDetailPage';
import ProtectedRoute from './components/admin/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import './App.css';
import './index.css';

function App() {
  useEffect(() => {
    AOS.init(getAosConfig());
  }, []);

  return (
    <div className="App">
      <AuthProvider>
        <SettingsProvider>
          <ThemeProvider>
            <ContentProvider>
              <BrowserRouter>
                <DocumentHead />
                <ErrorBoundary>
                  <Routes>
                    {/* Public Routes */}
                    <Route path="/" element={<HomeRoute />} />
                    <Route path="/blog/:slug" element={<BlogDetailPage />} />
                    <Route path="/:slug" element={<PageRenderer />} />

                    {/* Admin Routes */}
                    <Route path="/admin/login" element={<AdminLogin />} />
                    <Route element={<ProtectedRoute />}>
                      <Route path="/admin/dashboard" element={<AdminDashboard />} />
                      <Route path="/admin/branding" element={<BrandingSettings />} />
                      <Route path="/admin/content" element={<ContentEditor />} />
                      <Route path="/admin/settings" element={<SettingsEditor />} />
                      <Route path="/admin/seo" element={<SeoSettings />} />
                      <Route path="/admin/contacts" element={<ContactInbox />} />
                      <Route path="/admin/media" element={<MediaLibrary />} />
                      <Route path="/admin/audit" element={<AuditLogViewer />} />
                      <Route path="/admin/blog" element={<BlogManager />} />
                      <Route path="/admin/users" element={<UserManager />} />
                      <Route path="/admin/live-preview" element={<LivePreview />} />
                      <Route path="/admin/page-builder" element={<PageBuilder />} />
                      <Route path="/admin/pages" element={<PagesManager />} />
                      <Route path="/admin/pages/:id" element={<PageEditor />} />
                    </Route>
                  </Routes>
                </ErrorBoundary>
              </BrowserRouter>
            </ContentProvider>
          </ThemeProvider>
        </SettingsProvider>
      </AuthProvider>
    </div>
  );
}

export default App;
