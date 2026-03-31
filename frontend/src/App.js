import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ContentProvider } from './context/ContentContext';
import { ThemeProvider } from './context/ThemeContext';
import { SettingsProvider } from './context/SettingsContext';
import { AuthProvider } from './context/AuthContext';
import './i18n'; // i18n initialisieren
import AOS from 'aos';
import 'aos/dist/aos.css';
import Header from './components/Header';
import Hero from './components/Hero';
import About from './components/About';
import Services from './components/Services';
import Portfolio from './components/Portfolio';
import Blog from './components/Blog';
import Contact from './components/Contact';
import Footer from './components/Footer';
import { useSettings } from './context/SettingsContext';
import AdminLogin from './components/admin/AdminLogin';
import AdminDashboard from './components/admin/AdminDashboard';
import BrandingSettings from './components/admin/BrandingSettings';
import ContentEditor from './components/admin/ContentEditor';
import SettingsEditor from './components/admin/SettingsEditor';
import BlogManager from './components/admin/BlogManager';
import BlogListPage from './components/BlogListPage';
import BlogDetailPage from './components/BlogDetailPage';
import ProtectedRoute from './components/admin/ProtectedRoute';
import './App.css';
import './index.css';

function MainSite() {
  const { getFeatureEnabled } = useSettings();
  const portfolioEnabled = getFeatureEnabled('feature.portfolio.enabled', true);
  const blogEnabled = getFeatureEnabled('feature.blog.enabled', true);
  const uploadEnabled = getFeatureEnabled('feature.contact.upload.enabled', true);

  return (
    <>
      <Header />
      <Hero />
      <About />
      <Services />
      {portfolioEnabled && <Portfolio />}
      {blogEnabled && <Blog />}
      <Contact uploadsEnabled={uploadEnabled} />
      <Footer />
    </>
  );
}

function App() {
  useEffect(() => {
    AOS.init({
      duration: 800,
      offset: 100,
      once: true,
      easing: 'ease-out-cubic',
    });
  }, []);

  return (
    <div className="App">
      <AuthProvider>
        <SettingsProvider>
          <ThemeProvider>
            <ContentProvider>
              <BrowserRouter>
                <Routes>
                  {/* Public Routes */}
                  <Route path="/" element={<MainSite />} />
                  <Route path="/blog" element={<BlogListPage />} />
                  <Route path="/blog/:slug" element={<BlogDetailPage />} />
                  
                  {/* Admin Routes */}
                  <Route path="/admin/login" element={<AdminLogin />} />
                  <Route element={<ProtectedRoute />}>
                    <Route path="/admin/dashboard" element={<AdminDashboard />} />
                    <Route path="/admin/branding" element={<BrandingSettings />} />
                    <Route path="/admin/content" element={<ContentEditor />} />
                    <Route path="/admin/settings" element={<SettingsEditor />} />
                    <Route path="/admin/blog" element={<BlogManager />} />
                  </Route>
                </Routes>
              </BrowserRouter>
            </ContentProvider>
          </ThemeProvider>
        </SettingsProvider>
      </AuthProvider>
    </div>
  );
}

export default App;
