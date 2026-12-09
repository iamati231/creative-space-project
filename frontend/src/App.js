import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ContentProvider, useContent } from './context/ContentContext';
import { ThemeProvider } from './context/ThemeContext';
import { SettingsProvider } from './context/SettingsContext';
import { AuthProvider } from './context/AuthContext';
import './i18n'; // i18n initialisieren
import AOS from 'aos';
import 'aos/dist/aos.css';
import { getAosConfig } from './utils/aosConfig';
import Header from './components/Header';
import Footer from './components/Footer';
import { SectionRenderer } from './sections/SectionRenderer';
import { useSettings } from './context/SettingsContext';
import AdminLogin from './components/admin/AdminLogin';
import AdminDashboard from './components/admin/AdminDashboard';
import BrandingSettings from './components/admin/BrandingSettings';
import ContentEditor from './components/admin/ContentEditor';
import SettingsEditor from './components/admin/SettingsEditor';
import BlogManager from './components/admin/BlogManager';
import LivePreview from './components/admin/LivePreview';
import PageBuilder from './components/admin/PageBuilder';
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

const DEFAULT_BLOCK_ORDER = [
  { id: 'hero', enabled: true },
  { id: 'about', enabled: true },
  { id: 'services', enabled: true },
  { id: 'portfolio', enabled: true },
  { id: 'blog', enabled: true },
  { id: 'contact', enabled: true },
];

function MainSite() {
  const { getFeatureEnabled } = useSettings();
  const content = useContent();
  const portfolioFeatureOn = getFeatureEnabled('feature.portfolio.enabled', true);
  const blogFeatureOn = getFeatureEnabled('feature.blog.enabled', true);

  const blockOrder = Array.isArray(content.blockOrder) && content.blockOrder.length > 0
    ? content.blockOrder
    : DEFAULT_BLOCK_ORDER;

  const loading = Boolean(content.isLoading);
  const sectionMap = {
    hero: <SectionRenderer type="hero" variant="default" anchor="hero" content={content.hero} />,
    about: <SectionRenderer type="about" variant="default" anchor="about" content={content.about} />,
    services: <SectionRenderer type="services" variant="default" anchor="services" content={content.services} loading={loading} />,
    portfolio: portfolioFeatureOn
      ? <SectionRenderer type="portfolio" variant="default" anchor="portfolio" content={content.portfolio} loading={loading} />
      : null,
    blog: blogFeatureOn ? <SectionRenderer type="blog" variant="default" anchor="blog" content={content.blog} /> : null,
    contact: <SectionRenderer type="contact" variant="default" anchor="contact" content={content.contact} />,
  };

  const customSections = Array.isArray(content.customSections) ? content.customSections : [];
  const customSectionMap = customSections.reduce((acc, section) => {
    if (!section?.id) return acc;
    acc[section.id] = (
      <SectionRenderer type="custom" variant={section.template === 'cards' ? 'cards' : 'text'} anchor={section.id} content={section} />
    );
    return acc;
  }, {});

  // Pre-compute parity for each enabled block (Hero is excluded from alternation count
  // because it has its own full-bleed background)
  const parityMap = {};
  let sectionCount = 0;
  blockOrder.filter(b => b.enabled).forEach(b => {
    if (b.id === 'hero') return; // Hero keeps its own background
    parityMap[b.id] = sectionCount % 2 === 0 ? 'even' : 'odd';
    sectionCount++;
  });

  return (
    <>
      <Header />
      {blockOrder
        .filter(b => b.enabled)
        .map((b) => {
          const builtIn = sectionMap[b.id];
          const custom = customSectionMap[b.id];
          if (builtIn === null) return null;
          const rendered = builtIn || custom;
          if (!rendered) return null;

          const parity = parityMap[b.id];
          // Hero: no wrapper, keep its own background
          if (!parity) return <React.Fragment key={b.id}>{rendered}</React.Fragment>;

          return (
            <div key={b.id} data-section-parity={parity}>
              {rendered}
            </div>
          );
        })}
      <Footer />
    </>
  );
}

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
                <ErrorBoundary>
                  <Routes>
                    {/* Public Routes */}
                    <Route path="/" element={<MainSite />} />
                    <Route path="/blog/:slug" element={<BlogDetailPage />} />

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
