import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const resources = {
  de: {
    translation: {
      // Header & Navigation
      "nav.home": "Home",
      "nav.about": "Über uns",
      "nav.services": "Leistungen",
      "nav.portfolio": "Portfolio",
      "nav.blog": "Blog",
      "nav.contact": "Kontakt",
      
      // Hero
      "hero.cta.primary": "Kontakt aufnehmen",
      "hero.cta.secondary": "Portfolio entdecken",
      
      // About
      "about.title": "Über uns",
      "about.cta": "Mehr erfahren",
      
      // Services
      "services.title": "Unsere Leistungen",
      
      // Portfolio
      "portfolio.title": "Portfolio",
      "portfolio.viewProject": "Projekt ansehen",
      
      // Blog
      "blog.title": "Blog",
      "blog.readMore": "Weiterlesen",
      
      // Contact Form
      "contact.title": "Kontakt",
      "contact.form.name": "Name",
      "contact.form.email": "E-Mail",
      "contact.form.subject": "Betreff",
      "contact.form.message": "Nachricht",
      "contact.form.submit": "Nachricht senden",
      "contact.form.sending": "Wird gesendet...",
      "contact.form.success": "Nachricht erfolgreich gesendet!",
      "contact.form.error": "Fehler beim Senden der Nachricht.",
      
      // Footer
      "footer.rights": "Alle Rechte vorbehalten",
      
      // Admin
      "admin.login": "Anmelden",
      "admin.logout": "Abmelden",
      "admin.dashboard": "Dashboard",
      "admin.branding": "Branding",
      "admin.content": "Content",
      "admin.settings": "Einstellungen",
      "admin.welcome": "Willkommen im Admin-Bereich",
      "admin.health.title": "System-Status",
      "admin.quickActions": "Schnellzugriff",
      
      // Common
      "common.save": "Speichern",
      "common.cancel": "Abbrechen",
      "common.edit": "Bearbeiten",
      "common.delete": "Löschen",
      "common.loading": "Laden...",
      "common.success": "Erfolgreich",
      "common.error": "Fehler",
      "common.back": "Zurück",
      "common.next": "Weiter",
    }
  },
  en: {
    translation: {
      // Header & Navigation
      "nav.home": "Home",
      "nav.about": "About",
      "nav.services": "Services",
      "nav.portfolio": "Portfolio",
      "nav.blog": "Blog",
      "nav.contact": "Contact",
      
      // Hero
      "hero.cta.primary": "Get in Touch",
      "hero.cta.secondary": "Explore Portfolio",
      
      // About
      "about.title": "About Us",
      "about.cta": "Learn More",
      
      // Services
      "services.title": "Our Services",
      
      // Portfolio
      "portfolio.title": "Portfolio",
      "portfolio.viewProject": "View Project",
      
      // Blog
      "blog.title": "Blog",
      "blog.readMore": "Read More",
      
      // Contact Form
      "contact.title": "Contact",
      "contact.form.name": "Name",
      "contact.form.email": "Email",
      "contact.form.subject": "Subject",
      "contact.form.message": "Message",
      "contact.form.submit": "Send Message",
      "contact.form.sending": "Sending...",
      "contact.form.success": "Message sent successfully!",
      "contact.form.error": "Error sending message.",
      
      // Footer
      "footer.rights": "All rights reserved",
      
      // Admin
      "admin.login": "Login",
      "admin.logout": "Logout",
      "admin.dashboard": "Dashboard",
      "admin.branding": "Branding",
      "admin.content": "Content",
      "admin.settings": "Settings",
      "admin.welcome": "Welcome to Admin Area",
      "admin.health.title": "System Status",
      "admin.quickActions": "Quick Actions",
      
      // Common
      "common.save": "Save",
      "common.cancel": "Cancel",
      "common.edit": "Edit",
      "common.delete": "Delete",
      "common.loading": "Loading...",
      "common.success": "Success",
      "common.error": "Error",
      "common.back": "Back",
      "common.next": "Next",
    }
  }
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'de',
    supportedLngs: ['de', 'en'],
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
    },
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
