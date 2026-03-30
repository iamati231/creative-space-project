package de.creativespace.backend.translations;

import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

@Component
@Order(4)
public class TranslationSeeder implements CommandLineRunner {

    private final TranslationService translationService;

    public TranslationSeeder(TranslationService translationService) {
        this.translationService = translationService;
    }

    @Override
    public void run(String... args) {
        seedTranslations();
    }

    private void seedTranslations() {
        // German translations
        seed("nav.home", "de", "Home", "UI");
        seed("nav.about", "de", "Über uns", "UI");
        seed("nav.services", "de", "Leistungen", "UI");
        seed("nav.portfolio", "de", "Portfolio", "UI");
        seed("nav.blog", "de", "Blog", "UI");
        seed("nav.contact", "de", "Kontakt", "UI");
        
        seed("hero.cta.primary", "de", "Kontakt aufnehmen", "UI");
        seed("hero.cta.secondary", "de", "Portfolio entdecken", "UI");
        
        seed("admin.dashboard", "de", "Dashboard", "UI");
        seed("admin.branding", "de", "Branding", "UI");
        seed("admin.content", "de", "Content", "UI");
        seed("admin.settings", "de", "Einstellungen", "UI");
        seed("admin.login", "de", "Anmelden", "UI");
        seed("admin.logout", "de", "Abmelden", "UI");
        seed("admin.welcome", "de", "Willkommen im Admin-Bereich", "UI");
        seed("admin.health.title", "de", "System-Status", "UI");
        seed("admin.quickActions", "de", "Schnellzugriff", "UI");
        
        // English translations
        seed("nav.home", "en", "Home", "UI");
        seed("nav.about", "en", "About", "UI");
        seed("nav.services", "en", "Services", "UI");
        seed("nav.portfolio", "en", "Portfolio", "UI");
        seed("nav.blog", "en", "Blog", "UI");
        seed("nav.contact", "en", "Contact", "UI");
        
        seed("hero.cta.primary", "en", "Get in Touch", "UI");
        seed("hero.cta.secondary", "en", "Explore Portfolio", "UI");
        
        seed("admin.dashboard", "en", "Dashboard", "UI");
        seed("admin.branding", "en", "Branding", "UI");
        seed("admin.content", "en", "Content", "UI");
        seed("admin.settings", "en", "Settings", "UI");
        seed("admin.login", "en", "Login", "UI");
        seed("admin.logout", "en", "Logout", "UI");
        seed("admin.welcome", "en", "Welcome to Admin Area", "UI");
        seed("admin.health.title", "en", "System Status", "UI");
        seed("admin.quickActions", "en", "Quick Actions", "UI");
    }

    private void seed(String key, String langCode, String value, String category) {
        if (translationService.getTranslation(key, langCode).isEmpty()) {
            translationService.createOrUpdateTranslation(key, langCode, value, category);
        }
    }
}
