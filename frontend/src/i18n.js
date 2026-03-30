import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const resources = {
  de: {
    translation: {
      // Header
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
      "about.cta": "Mehr erfahren",
      
      // Contact Form
      "contact.form.name": "Name",
      "contact.form.email": "E-Mail",
      "contact.form.subject": "Betreff",
      "contact.form.message": "Nachricht",
      "contact.form.submit": "Nachricht senden",
      "contact.form.sending": "Wird gesendet...",
      "contact.form.success": "Nachricht erfolgreich gesendet!",
      "contact.form.error": "Fehler beim Senden der Nachricht.",
      
      // Admin
      "admin.login": "Anmelden",
      "admin.logout": "Abmelden",
      "admin.dashboard": "Dashboard",
      "admin.branding": "Branding",
      "admin.content": "Content",
      "admin.settings": "Einstellungen",
      
      // Common
      "common.save": "Speichern",
      "common.cancel": "Abbrechen",
      "common.edit": "Bearbeiten",
      "common.delete": "Löschen",
      "common.loading": "Laden...",
      "common.success": "Erfolgreich",
      "common.error": "Fehler",
    }
  },
  en: {
    translation: {
      // Header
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
      "about.cta": "Learn More",
      
      // Contact Form
      "contact.form.name": "Name",
      "contact.form.email": "Email",
      "contact.form.subject": "Subject",
      "contact.form.message": "Message",
      "contact.form.submit": "Send Message",
      "contact.form.sending": "Sending...",
      "contact.form.success": "Message sent successfully!",
      "contact.form.error": "Error sending message.",
      
      // Admin
      "admin.login": "Login",
      "admin.logout": "Logout",
      "admin.dashboard": "Dashboard",
      "admin.branding": "Branding",
      "admin.content": "Content",
      "admin.settings": "Settings",
      
      // Common
      "common.save": "Save",
      "common.cancel": "Cancel",
      "common.edit": "Edit",
      "common.delete": "Delete",
      "common.loading": "Loading...",
      "common.success": "Success",
      "common.error": "Error",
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
