package de.creativespace.backend.settings;

import de.creativespace.backend.config.AppProperties;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Legt Default-Settings beim Start an, sofern sie noch nicht in der DB existieren.
 * Bestehende Werte werden NICHT überschrieben.
 */
@Component
public class SettingsSeeder implements CommandLineRunner {

    private final SettingsService settingsService;
    private final AppProperties appProperties;

    public SettingsSeeder(SettingsService settingsService, AppProperties appProperties) {
        this.settingsService = settingsService;
        this.appProperties = appProperties;
    }

    /**
     * Aktuelle Migrationsnummer für {@link #migrateThemeDefaults()}. Hochzählen, wenn ein neuer
     * Eintrag zu THEME_COLOR_FIXES hinzukommt, damit bereits migrierte Installationen den neuen
     * Fix trotzdem einmalig anwenden.
     */
    private static final int CURRENT_THEME_MIGRATION_VERSION = 1;

    /** Ein per Issue #20 korrigierter Preset-Default (alter Wert vor der Kontrastkorrektur → neuer Wert). */
    private record ColorFix(String presetId, String settingKey, String oldDefault, String newDefault) {}

    // Nur die Keys, deren Default sich durch die WCAG-Kontrastkorrektur (Issue #20) tatsächlich
    // geändert hat - alle anderen Presets/Felder sind unverändert, eine Migration dafür wäre ein No-op.
    private static final List<ColorFix> THEME_COLOR_FIXES = List.of(
            new ColorFix("tech-blue-magenta",  "branding.secondaryColor", "#00D4FF", "#009AB9"),
            new ColorFix("pastel-turquoise",   "branding.secondaryColor", "#40E0D0", "#2EA297"),
            new ColorFix("fresh-peach-forest", "branding.secondaryColor", "#22C55E", "#1CA34E"),
            new ColorFix("calm-mint-rose",     "branding.secondaryColor", "#98E6C0", "#63967D"),
            new ColorFix("ocean",              "branding.primaryColor",   "#0EA5E9", "#0D99D8"),
            new ColorFix("ocean",              "branding.secondaryColor", "#14B8A6", "#12A191"),
            new ColorFix("sunset",             "branding.primaryColor",   "#F97316", "#E66A14"),
            new ColorFix("forest",             "branding.secondaryColor", "#22C55E", "#1CA34E")
    );

    @Override
    public void run(String... args) {
        seedMail();
        seedSystem();
        seedContact();
        seedFeatures();
        seedBranding();
        seedSeo();
        seedContent();
        migrateThemeDefaults();
    }

    /**
     * Einmalige, idempotente Korrektur für bereits aktive Installationen: Issue #20 hat die
     * Default-Farben einiger Presets angepasst (WCAG-Kontrast). Für das aktuell aktive Preset wird
     * pro betroffenem Key geprüft, ob der gespeicherte Wert noch exakt dem ALTEN Default entspricht
     * (= nie vom Benutzer angepasst) - nur dann wird er auf den neuen Default aktualisiert. Weicht er
     * ab, ist es eine echte Benutzeranpassung und bleibt unverändert. Gate über
     * system.theme.migrationVersion macht wiederholte Läufe wirkungslos.
     */
    // Package-private (not private) so SettingsSeederTest can exercise it directly.
    void migrateThemeDefaults() {
        int version;
        try {
            version = Integer.parseInt(settingsService.get("system.theme.migrationVersion", "0"));
        } catch (NumberFormatException e) {
            version = 0;
        }
        if (version >= CURRENT_THEME_MIGRATION_VERSION) {
            return;
        }

        String activePreset = settingsService.get("branding.theme.active", "classic");
        for (ColorFix fix : THEME_COLOR_FIXES) {
            if (!fix.presetId().equals(activePreset)) continue;
            String current = settingsService.getOrNull(fix.settingKey());
            if (fix.oldDefault().equalsIgnoreCase(current)) {
                settingsService.set(fix.settingKey(), fix.newDefault());
            }
        }
        settingsService.set("system.theme.migrationVersion", String.valueOf(CURRENT_THEME_MIGRATION_VERSION));
    }

    // ── MAIL ────────────────────────────────────────────────────────────────────

    private void seedMail() {
        String defaultTo     = appProperties.getMail().getTo();
        String defaultSender = appProperties.getMail().getSender();

        init("mail.to",             defaultTo != null && !defaultTo.isBlank() ? defaultTo : "admin@example.com",
                "MAIL", "Empfänger-Adresse für eingehende Kontaktanfragen");
        init("mail.sender",         defaultSender,
                "MAIL", "Technische Absender-Adresse (SMTP-Sender)");
        init("mail.subject.prefix", "Neue Kontaktanfrage",
                "MAIL", "Präfix im E-Mail-Betreff");
    }

    // ── SYSTEM ──────────────────────────────────────────────────────────────────

    private void seedSystem() {
        init("site.name",    "CreativeSpace",              "SYSTEM", "Website-Name");
        init("site.tagline", "Kreativität trifft Innovation.", "SYSTEM", "Tagline / Slogan");
        init("site.url",     "http://localhost",           "SYSTEM", "Öffentliche URL der Website");
        init("system.theme.migrationVersion", "0", "SYSTEM", "Interner Stand der Theme-Default-Migration (siehe migrateThemeDefaults)");
    }

    // ── CONTACT ─────────────────────────────────────────────────────────────────

    private void seedContact() {
        init("contact.max.files",        "5",                             "CONTACT", "Max. Dateianzahl pro Kontaktformular");
        init("contact.max.file.size.mb", "10",                            "CONTACT", "Max. Dateigröße in MB");
        init("contact.allowed.types",    "pdf,doc,docx,png,jpg,jpeg,zip", "CONTACT", "Erlaubte Dateiendungen (kommagetrennt)");
    }

    // ── FEATURE FLAGS ────────────────────────────────────────────────────────────

    private void seedFeatures() {
        init("feature.blog.enabled",           "true", "FEATURE", "Blog-Bereich anzeigen");
        init("feature.portfolio.enabled",      "true", "FEATURE", "Portfolio-Bereich anzeigen");
        init("feature.contact.upload.enabled", "true", "FEATURE", "Datei-Upload im Kontaktformular aktivieren");
    }

    // ── BRANDING (Logo, Farben, Schriften) ───────────────────────────────────────

    private void seedBranding() {
        // Logo & Favicon
        init("branding.logoUrl",    "",  "BRANDING", "URL zum Logo (z.B. /api/public/assets/logo.png)");
        init("branding.faviconUrl", "",  "BRANDING", "URL zum Favicon (z.B. /api/public/assets/favicon.ico)");
        init("branding.logoText",   "CreativeSpace", "BRANDING", "Fallback-Text wenn kein Logo-Bild vorhanden");
        init("branding.logoDisplay", "both", "BRANDING", "Anzeige: logo | text | both");
        init("branding.logoPosition", "left", "BRANDING", "Logo-Position relativ zum Text: left | right | top | bottom");
        init("branding.logoSize", "42", "BRANDING", "Logo-Größe in Pixel (z.B. 42)");


        // Theme-Presets
        init("branding.theme.mode", "preset", "BRANDING", "Theme-Modus: preset | custom");
        init("branding.theme.active", "classic", "BRANDING", "Aktiv gewähltes Theme-Preset");
        // The 13 built-in presets live in the frontend's themeTemplates.ts and are merged in
        // (mergePresetsWithBuiltins) field-wise over whatever is stored here - this key is only
        // a place to persist genuine custom presets an admin creates, never a second built-in
        // registry to keep in sync by hand (see Issue #20).
        init("branding.theme.presets", "[]", "BRANDING", "Vom Admin angelegte Custom-Presets als JSON (leer = nur eingebaute Presets)");
        // Farben (CSS Custom Properties)
        init("branding.primaryColor",     "#6366f1", "BRANDING", "Primärfarbe (Buttons, Links, Highlights)");
        init("branding.secondaryColor",   "#8b5cf6", "BRANDING", "Sekundärfarbe (Akzente, Hover-Effekte)");
        init("branding.accentColor",      "#ec4899", "BRANDING", "Akzentfarbe (CTAs, besondere Elemente)");
        init("branding.backgroundColor",  "#F8FAFC", "BRANDING", "Hintergrundfarbe");
        init("branding.surfaceColor",     "#FFFFFF", "BRANDING", "Oberflächen-Farbe (Cards, Panels)");
        init("branding.textColor",        "#0F172A", "BRANDING", "Textfarbe");
        init("branding.textMutedColor",   "#475569", "BRANDING", "Gedämpfte Textfarbe (Sekundärtext)");

        // Dark-Mode-Overrides + funktionale Rollen (leer = kein Override, Resolver berechnet den Wert;
        // siehe themePalette.ts). Niemals mit einem berechneten Default seeden, sonst zählt ein frisch
        // angelegter Key fälschlich als echter Override.
        init("branding.primaryColorDark",      "", "BRANDING", "Override: Primärfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.secondaryColorDark",    "", "BRANDING", "Override: Sekundärfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.accentColorDark",       "", "BRANDING", "Override: Akzentfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.backgroundColorDark",   "", "BRANDING", "Override: Hintergrundfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.surfaceColorDark",      "", "BRANDING", "Override: Oberflächenfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.textColorDark",         "", "BRANDING", "Override: Textfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.linkColor",             "", "BRANDING", "Override: Link-Farbe Light Mode (leer = automatisch berechnet)");
        init("branding.linkColorDark",         "", "BRANDING", "Override: Link-Farbe Dark Mode (leer = automatisch berechnet)");
        init("branding.ctaBackgroundColor",    "", "BRANDING", "Override: CTA-Hintergrund Light Mode (leer = automatisch berechnet)");
        init("branding.ctaBackgroundColorDark","", "BRANDING", "Override: CTA-Hintergrund Dark Mode (leer = automatisch berechnet)");
        init("branding.ctaTextColor",          "", "BRANDING", "Override: CTA-Textfarbe Light Mode (leer = automatisch berechnet)");
        init("branding.ctaTextColorDark",      "", "BRANDING", "Override: CTA-Textfarbe Dark Mode (leer = automatisch berechnet)");
        init("branding.focusRingColor",        "", "BRANDING", "Override: Fokusring Light Mode (leer = automatisch berechnet)");
        init("branding.focusRingColorDark",    "", "BRANDING", "Override: Fokusring Dark Mode (leer = automatisch berechnet)");

        // Typografie
        init("branding.fontFamily",       "Inter, system-ui, sans-serif", "BRANDING", "Haupt-Schriftart");
        init("branding.fontHeading",      "Poppins, sans-serif",          "BRANDING", "Überschriften-Schriftart");
        init("branding.fontSizeBase",     "16px",                         "BRANDING", "Basis-Schriftgröße (z.B. 16px)");

        init("branding.layoutVariant", "comfortable", "BRANDING", "Layout-Variante: comfortable | compact | spacious");
        init("branding.sectionSpacing", "100px", "BRANDING", "Vertikaler Abschnittsabstand");
        init("branding.headerSpacing", "1.2rem", "BRANDING", "Header Padding oben/unten");
        init("branding.aboutSpacing", "var(--section-spacing)", "BRANDING", "Abschnittsabstand für About");
        init("branding.servicesSpacing", "var(--section-spacing)", "BRANDING", "Abschnittsabstand für Services");
        init("branding.portfolioSpacing", "var(--section-spacing)", "BRANDING", "Abschnittsabstand für Portfolio");
        init("branding.blogSpacing", "var(--section-spacing)", "BRANDING", "Abschnittsabstand für Blog");
        init("branding.contactSpacing", "var(--section-spacing)", "BRANDING", "Abschnittsabstand für Kontakt");
        init("branding.containerMaxWidth", "1200px", "BRANDING", "Maximale Container-Breite");
        init("branding.contentGap", "2rem", "BRANDING", "Abstand zwischen Content-Elementen");
        init("branding.cardPadding", "2.5rem", "BRANDING", "Standard Innenabstand für Cards");
        init("branding.radiusBase", "15px", "BRANDING", "Standard Border-Radius");
        init("branding.shadowStrength", "medium", "BRANDING", "Schattenstärke: soft | medium | strong");
    }

    // ── SEO ──────────────────────────────────────────────────────────────────────

    private void seedSeo() {
        init("seo.metaTitle", "CreativeSpace – Kreativität trifft Innovation", "SEO", "Meta Title für die Startseite");
        init("seo.metaDescription", "CreativeSpace entwickelt moderne Webauftritte, Branding und digitale Erlebnisse für Unternehmen.", "SEO", "Meta Description für Suchmaschinen");
        init("seo.keywords", "webdesign,branding,agentur,seo,creative", "SEO", "Kommagetrennte Keywords");
        init("seo.ogTitle", "CreativeSpace – Kreative Digitalagentur", "SEO", "OpenGraph Titel");
        init("seo.ogDescription", "Wir gestalten digitale Erlebnisse, die begeistern.", "SEO", "OpenGraph Beschreibung");
        init("seo.ogImage", "", "SEO", "OpenGraph Bild-URL");
        init("seo.canonicalUrl", "http://localhost", "SEO", "Kanonische URL der Seite");
        init("seo.robotsIndex", "true", "SEO", "Suchmaschinen dürfen indexieren (true/false)");
    }

    // ── CONTENT (UI-Texte – pro Kunde anpassbar) ─────────────────────────────────

    private void seedContent() {

        // Header
        init("content.header.brand",
                "CreativeSpace", "CONTENT", "Website-Name in der Navigation");
        init("content.header.navLinks",
                """
                [{"label":"Home","href":"#hero"},{"label":"Über uns","href":"#about"},\
                {"label":"Leistungen","href":"#services"},{"label":"Portfolio","href":"#portfolio"},\
                {"label":"Blog","href":"#blog"},{"label":"Kontakt","href":"#contact"}]""",
                "CONTENT", "Navigationslinks (JSON-Array)");

        // Hero
        init("content.hero.title",
                "Wir gestalten digitale Erlebnisse, die begeistern", "CONTENT", "Hero-Überschrift");
        init("content.hero.subtitle",
                "Innovative Webdesigns und kreative Lösungen für Ihr Unternehmen. Mit Leidenschaft für das Detail schaffen wir einzigartige digitale Präsenzen.",
                "CONTENT", "Hero-Untertitel");
        init("content.hero.buttons",
                """
                {"primary":{"label":"Kontakt aufnehmen","href":"#contact"},\
                "secondary":{"label":"Portfolio entdecken","href":"#portfolio"}}""",
                "CONTENT", "Hero-Buttons (JSON)");

        // About
        init("content.about.sectionTitle", "Über uns",                    "CONTENT", "Abschnittsüberschrift Über uns");
        init("content.about.heading",      "Kreativität trifft Technologie", "CONTENT", "Über-uns-Hauptüberschrift");
        init("content.about.badge",        "⭐ Top Rated Agency",          "CONTENT", "Badge-Text");
        init("content.about.paragraphs",
                """
                ["Unser kreatives Team besteht aus leidenschaftlichen Designern und Entwicklern, \
                die sich auf außergewöhnliche digitale Erlebnisse spezialisiert haben. Wir glauben \
                an die perfekte Balance zwischen Ästhetik und Funktionalität.",\
                "Seit unserer Gründung arbeiten wir mit Unternehmen aller Größen und Branchen zusammen. \
                Unsere Philosophie: komplexe Ideen in benutzerfreundliche Designs verwandeln."]""",
                "CONTENT", "Über-uns-Absätze (JSON-Array)");
        init("content.about.stats",
                """
                [{"value":"150+","label":"Projekte"},{"value":"50+","label":"Kunden"},{"value":"8+","label":"Jahre"}]""",
                "CONTENT", "Statistiken (JSON-Array)");
        init("content.about.button",
                """
                {"label":"Mehr erfahren","href":"#contact"}""",
                "CONTENT", "Über-uns-Button (JSON)");
        init("content.about.image",
                """
                {"src":"https://images.unsplash.com/photo-1522071820081-009f0129c71c?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80","alt":"Team bei der Arbeit"}""",
                "CONTENT", "Über-uns-Bild (JSON)");

        // Services
        init("content.services.sectionTitle", "Unsere Leistungen", "CONTENT", "Abschnittsüberschrift Leistungen");
        init("content.services.items",
                """
                [{"icon":"fas fa-desktop","title":"Webdesign","text":"Moderne, responsive Websites für alle Geräte mit optimaler User Experience.","delay":100},\
                {"icon":"fas fa-code","title":"Entwicklung","text":"Maßgeschneiderte Lösungen von Landing Pages bis komplexen Webplattformen.","delay":200},\
                {"icon":"fas fa-chart-line","title":"SEO & Marketing","text":"Mehr Sichtbarkeit durch professionelle Suchmaschinenoptimierung.","delay":300}]""",
                "CONTENT", "Leistungskarten (JSON-Array)");

        // Portfolio
        init("content.portfolio.sectionTitle", "Unser Portfolio", "CONTENT", "Abschnittsüberschrift Portfolio");
        init("content.portfolio.slides",
                """
                [{"bg":"https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80","title":"Website-Relaunch","subtitle":"Responsive Design mit Shop-Integration","tag":"E-Commerce"},\
                {"bg":"https://images.unsplash.com/photo-1461749280684-dccba630e2f6?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80","title":"Tech-Branding","subtitle":"Logo + Corporate Design + Website","tag":"Branding"},\
                {"bg":"https://images.unsplash.com/photo-1517433456452-f9633a875f6f?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80","title":"App-Entwicklung","subtitle":"Dashboard + Analyse-Funktionen","tag":"Development"},\
                {"bg":"https://images.unsplash.com/photo-1522071820081-009f0129c71c?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80","title":"Webportal","subtitle":"LMS mit Forum + Kursmanagement","tag":"Webportal"}]""",
                "CONTENT", "Portfolio-Slides (JSON-Array)");

        // Blog
        init("content.blog.sectionTitle", "Blog & News",    "CONTENT", "Abschnittsüberschrift Blog");
        init("content.blog.readMoreLabel", "Weiterlesen →", "CONTENT", "Weiterlesen-Label");
        init("content.blog.posts",
                """
                [{"image":"https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=600&q=80","date":"06.03.2026","author":"Anna Schmidt","title":"Webdesign-Trends 2026","excerpt":"Die Zukunft des Webdesigns mit KI-gestützten Tools und 3D-Elementen."},\
                {"image":"https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=600&q=80","date":"05.03.2026","author":"Max Müller","title":"User Experience ist König","excerpt":"Warum UX wichtiger ist als je zuvor und wie du sie verbesserst."},\
                {"image":"https://images.unsplash.com/photo-1432888622747-4eb9a8efeb07?auto=format&fit=crop&w=600&q=80","date":"04.03.2026","author":"Lisa Wagner","title":"SEO 2026 Strategien","excerpt":"Neue Algorithmen und die wichtigsten Ranking-Faktoren im Überblick."},\
                {"image":"https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=600&q=80","date":"03.03.2026","author":"Tom Fischer","title":"Mobile First Design","excerpt":"Über 70%% des Traffics kommt von Smartphones – bist du bereit?"}]""",
                "CONTENT", "Blog-Beiträge (JSON-Array)");

        // Contact
        init("content.contact.sectionTitle", "Kontakt",                        "CONTENT", "Abschnittsüberschrift Kontakt");
        init("content.contact.heading",       "Lassen Sie uns zusammenarbeiten", "CONTENT", "Kontakt-Überschrift");
        init("content.contact.subtext",       "Haben Sie ein Projekt? Kontaktieren Sie uns!", "CONTENT", "Kontakt-Untertext");
        init("content.contact.info",
                """
                {"address":"Berlin, Deutschland","phone":"+49 30 12345678","email":"hello@creativespace.de"}""",
                "CONTENT", "Kontaktdaten (JSON)");
        init("content.contact.socials",
                """
                [{"icon":"fab fa-facebook-f","href":"#"},{"icon":"fab fa-twitter","href":"#"},\
                {"icon":"fab fa-instagram","href":"#"},{"icon":"fab fa-linkedin-in","href":"#"}]""",
                "CONTENT", "Social-Media-Links (JSON-Array)");
        init("content.contact.form",
                """
                {"namePlaceholder":"Name *","emailPlaceholder":"E-Mail *","subjectPlaceholder":"Betreff (optional)",\
                "messagePlaceholder":"Nachricht *","dropzoneText":"Dateien hierher ziehen oder klicken",\
                "dropzoneDragging":"Dateien hier ablegen!","dropzoneHint":"Erlaubt: {{types}} • max. {{maxSizeMb}}MB • bis zu {{maxFiles}} Dateien",\
                "uploadLabel":"Dokumente anhängen (optional)","submitLabel":"Nachricht senden",\
                "sendingLabel":"Sendet...","successMsg":"✅ Nachricht erfolgreich gesendet!"}""",
                "CONTENT", "Kontaktformular-Texte (JSON)");

        // Footer
        init("content.footer.brand",    "CreativeSpace",                "CONTENT", "Footer-Markenname");
        init("content.footer.tagline",  "Kreativität trifft Innovation.", "CONTENT", "Footer-Tagline");
        init("content.footer.copyright",
                "© " + java.time.Year.now().getValue() + " CreativeSpace. Alle Rechte vorbehalten.",
                "CONTENT", "Copyright-Text");
        init("content.footer.navLinks",
                """
                [{"label":"Home","href":"#hero"},{"label":"Über uns","href":"#about"},\
                {"label":"Leistungen","href":"#services"},{"label":"Portfolio","href":"#portfolio"},\
                {"label":"Blog","href":"#blog"},{"label":"Kontakt","href":"#contact"}]""",
                "CONTENT", "Footer-Navigationslinks (JSON-Array)");
        init("content.footer.socials",
                """
                [{"icon":"fab fa-facebook-f","href":"#"},{"icon":"fab fa-twitter","href":"#"},\
                {"icon":"fab fa-instagram","href":"#"},{"icon":"fab fa-linkedin-in","href":"#"}]""",
                "CONTENT", "Footer-Social-Links (JSON-Array)");

        // Page Builder – Block-Reihenfolge
        init("content.page.blockOrder",
                """
                [{"id":"hero","enabled":true},{"id":"about","enabled":true},\
                {"id":"services","enabled":true},{"id":"portfolio","enabled":true},\
                {"id":"blog","enabled":true},{"id":"contact","enabled":true}]""",
                "CONTENT", "Seiten-Block-Reihenfolge (Page Builder)");
        init("content.page.customSections",
                "[]",
                "CONTENT", "Kundenspezifische Sektionen für Baukasten-Page-Builder");

        // SEO
        init("seo.metaTitle",       "CreativeSpace – Webdesign & Entwicklung",  "SEO", "Meta-Titel (Browser-Tab + Suchmaschine)");
        init("seo.metaDescription", "Kreative Webdesigns und maßgeschneiderte digitale Lösungen für Ihr Unternehmen.", "SEO", "Meta-Beschreibung (max. 160 Zeichen)");
        init("seo.keywords",        "Webdesign, Webentwicklung, SEO, Agentur",   "SEO", "Keywords (kommagetrennt)");
        init("seo.ogTitle",         "CreativeSpace – Webdesign & Entwicklung",   "SEO", "OG-Titel (Social Media)");
        init("seo.ogDescription",   "Kreative Webdesigns und maßgeschneiderte digitale Lösungen.", "SEO", "OG-Beschreibung (Social Media)");
        init("seo.ogImage",         "",  "SEO", "OG-Bild URL (Social Media Vorschau)");
        init("seo.canonicalUrl",    "",  "SEO", "Kanonische URL");
        init("seo.robotsIndex",     "true",  "SEO", "Suchmaschinen erlauben (true/false)");
    }

    // ── Hilfsmethode ─────────────────────────────────────────────────────────────

    private void init(String key, String value, String category, String description) {
        settingsService.initIfAbsent(key, value, category, description);
    }
}
