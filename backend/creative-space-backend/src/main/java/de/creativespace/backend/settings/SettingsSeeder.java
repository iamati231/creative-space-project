package de.creativespace.backend.settings;

import de.creativespace.backend.config.AppProperties;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Legt Default-Settings beim Start an, sofern sie noch nicht in der DB existieren.
 * Bestehende Werte werden NICHT überschrieben.
 */
@Component
// After TranslationSeeder (4), before the Settings-to-Pages migration (20), which reads what this seeds.
@Order(10)
public class SettingsSeeder implements CommandLineRunner {

    private final SettingsService settingsService;
    private final AppProperties appProperties;

    public SettingsSeeder(SettingsService settingsService, AppProperties appProperties) {
        this.settingsService = settingsService;
        this.appProperties = appProperties;
    }

    /**
     * Aktuelle Migrationsnummer für {@link #migrateThemeDefaults()}. Hochzählen, wenn eine neue,
     * versionierte Migrationsstufe hinzukommt, damit bereits (teilweise) migrierte Installationen
     * die neue Stufe trotzdem einmalig anwenden. Jede Stufe ist über ihr eigenes {@code if (version < N)}
     * einzeln gated, sodass ein Upgrade von JEDER älteren Version (inkl. 0, vor Issue #20) in einem
     * einzigen run() alle noch ausstehenden Stufen der Reihe nach anwendet.
     */
    private static final int CURRENT_THEME_MIGRATION_VERSION = 2;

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

    /**
     * The 6 base color roles of a theme, light values only. Package-private (not private): the
     * historical-palette test matrix in SettingsSeederIntegrationTest iterates these directly
     * instead of duplicating 13+5 themes' hex values a second time.
     */
    record RoleDefaults(String primary, String secondary, String accent,
                        String background, String surface, String text) {}

    /** Maps a role to its light/dark setting keys, for iterating RoleDefaults generically. */
    record RoleMapping(String lightKey, String darkKey, Function<RoleDefaults, String> accessor) {}

    static final List<RoleMapping> THEME_ROLES = List.of(
            new RoleMapping("branding.primaryColor",    "branding.primaryColorDark",    RoleDefaults::primary),
            new RoleMapping("branding.secondaryColor",  "branding.secondaryColorDark",  RoleDefaults::secondary),
            new RoleMapping("branding.accentColor",     "branding.accentColorDark",     RoleDefaults::accent),
            new RoleMapping("branding.backgroundColor", "branding.backgroundColorDark", RoleDefaults::background),
            new RoleMapping("branding.surfaceColor",    "branding.surfaceColorDark",    RoleDefaults::surface),
            new RoleMapping("branding.textColor",       "branding.textColorDark",       RoleDefaults::text)
    );

    // Shipped light-color defaults of the 13 former preset ids (Issue #20 state, i.e. AFTER the
    // THEME_COLOR_FIXES above) - the reference migrateThemeCatalogV2() uses to detect "this role
    // was never customized". Mirrors the old TOP_THEME_TEMPLATES content frontend-side verbatim.
    static final Map<String, RoleDefaults> LEGACY_THEME_DEFAULTS = Map.ofEntries(
            Map.entry("classic",            new RoleDefaults("#6366F1", "#8B5CF6", "#EC4899", "#F8FAFC", "#FFFFFF", "#0F172A")),
            Map.entry("tech-blue-magenta",   new RoleDefaults("#0A2540", "#009AB9", "#FF007F", "#F8FAFC", "#EEF4FF", "#0A2540")),
            Map.entry("minimal-black-red",   new RoleDefaults("#000000", "#1A1A1A", "#E63946", "#FFFFFF", "#F5F5F5", "#000000")),
            Map.entry("navy-beige-orange",   new RoleDefaults("#002B5B", "#1A4A8A", "#F2A900", "#FAF8F5", "#F4E1D2", "#002B5B")),
            Map.entry("conversion-classic",  new RoleDefaults("#002B5B", "#1A3A70", "#FF6B35", "#FAF9F6", "#FFFFFF", "#0F172A")),
            Map.entry("neon-energy",         new RoleDefaults("#4A00E0", "#8B00FF", "#FF007F", "#0D0D0D", "#1A0A2E", "#F5F5F5")),
            Map.entry("pastel-turquoise",    new RoleDefaults("#1A9E9E", "#2EA297", "#FF69B4", "#FFFCF5", "#F0FFFE", "#1A3A3A")),
            Map.entry("fresh-peach-forest",  new RoleDefaults("#013220", "#1CA34E", "#FFA500", "#FFF8F2", "#F0FFF4", "#1A2B1A")),
            Map.entry("calm-mint-rose",      new RoleDefaults("#2D7D56", "#63967D", "#FF9AAB", "#F0FFF8", "#FFF0F5", "#1A3A2A")),
            Map.entry("ocean",               new RoleDefaults("#0D99D8", "#12A191", "#22C55E", "#F8FAFC", "#FFFFFF", "#0F172A")),
            Map.entry("sunset",              new RoleDefaults("#E66A14", "#EF4444", "#F59E0B", "#F8FAFC", "#FFFFFF", "#0F172A")),
            Map.entry("forest",              new RoleDefaults("#16A34A", "#1CA34E", "#84CC16", "#F8FAFC", "#FFFFFF", "#0F172A")),
            Map.entry("minimal",             new RoleDefaults("#334155", "#64748B", "#0EA5E9", "#F8FAFC", "#FFFFFF", "#0F172A"))
    );

    /** The 5 canonical Issue #22 themes - light and dark defaults. Mirrors frontend themeTemplates.ts. */
    static final Map<String, RoleDefaults> NEW_THEME_LIGHT = Map.of(
            "classic", new RoleDefaults("#4338CA", "#7C3AED", "#DB2777", "#F8FAFC", "#FFFFFF", "#0F172A"),
            "ocean",   new RoleDefaults("#075985", "#0F766E", "#0891B2", "#F0F7FA", "#FFFFFF", "#102A43"),
            "minimal", new RoleDefaults("#18181B", "#71717A", "#B91C1C", "#FAFAFA", "#FFFFFF", "#18181B"),
            "sunset",  new RoleDefaults("#9A3412", "#A16207", "#B45309", "#FAF6EF", "#F1E7DA", "#35251D"),
            "forest",  new RoleDefaults("#166534", "#4D7C0F", "#A16207", "#F2F7F1", "#FFFFFF", "#18352A")
    );
    static final Map<String, RoleDefaults> NEW_THEME_DARK = Map.of(
            "classic", new RoleDefaults("#A5B4FC", "#C4B5FD", "#F472B6", "#111326", "#20233A", "#F1F5F9"),
            "ocean",   new RoleDefaults("#7DD3FC", "#5EEAD4", "#22D3EE", "#081C29", "#122D3C", "#E0F2FE"),
            "minimal", new RoleDefaults("#E4E4E7", "#A1A1AA", "#F87171", "#101012", "#222225", "#FAFAFA"),
            "sunset",  new RoleDefaults("#FDBA74", "#E7C49A", "#FB923C", "#211710", "#35261D", "#F5E9DA"),
            "forest",  new RoleDefaults("#86EFAC", "#BEF264", "#FCD34D", "#101E17", "#1D3025", "#EDF7EC")
    );

    /** Old preset id -> one of the 5 canonical ids that replaces it. Mirrors frontend LEGACY_THEME_ID_MAP. */
    static final Map<String, String> LEGACY_THEME_ID_MAP = Map.ofEntries(
            Map.entry("classic", "classic"), Map.entry("neon-energy", "classic"),
            Map.entry("ocean", "ocean"), Map.entry("tech-blue-magenta", "ocean"), Map.entry("pastel-turquoise", "ocean"),
            Map.entry("minimal", "minimal"), Map.entry("minimal-black-red", "minimal"),
            Map.entry("sunset", "sunset"), Map.entry("navy-beige-orange", "sunset"), Map.entry("conversion-classic", "sunset"),
            Map.entry("forest", "forest"), Map.entry("fresh-peach-forest", "forest"), Map.entry("calm-mint-rose", "forest")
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
     * Runs every still-outstanding, versioned theme migration step exactly once, in order, gated
     * by system.theme.migrationVersion - so an installation upgrading from ANY older version
     * (fresh, V1-only, or pre-Issue-#20) applies exactly the steps it's missing in one pass.
     *
     * All changes (id remap, every color key, the migration-version marker itself) are collected
     * into a single map and committed through ONE {@link SettingsService#setAll} call, which is
     * {@code @Transactional}: either every change lands, or (on a conflict) none does - no
     * partially-migrated state is ever observable. Calling through settingsService (a different,
     * already-proxied bean) also sidesteps the Spring self-invocation trap: if @Transactional were
     * instead put directly on this method, run() calling it as a plain "this.migrateThemeDefaults()"
     * would bypass the proxy and the annotation would silently do nothing.
     *
     * Concurrency: the migration-version write carries the row's own current version as its
     * expectedVersion, so if another instance (e.g. a concurrently starting replica in a rolling
     * deploy) already completed this exact step and committed first, this instance's whole batch
     * is rejected and rolled back atomically - there is nothing left for it to apply.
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

        Map<String, SettingsService.SettingUpdate> updates = new LinkedHashMap<>();
        if (version < 1) {
            collectThemeDefaultsV1(updates);
        }
        if (version < 2) {
            collectThemeCatalogV2(updates);
        }
        updates.put("system.theme.migrationVersion", new SettingsService.SettingUpdate(
                String.valueOf(CURRENT_THEME_MIGRATION_VERSION),
                settingsService.getVersionOrNull("system.theme.migrationVersion")));

        try {
            settingsService.setAll(updates);
        } catch (ObjectOptimisticLockingFailureException e) {
            // Another instance already completed this migration step first; our batch rolled back
            // atomically, which is the correct outcome - nothing to do.
        }
    }

    /**
     * Collects V1 (Issue #20 WCAG contrast fixes) updates for the currently active preset's
     * still-unmigrated light color keys. Historically light-only: the *Dark override keys didn't
     * exist yet when these fixes shipped, so there is no dark counterpart to consider here.
     */
    private void collectThemeDefaultsV1(Map<String, SettingsService.SettingUpdate> updates) {
        String activePreset = settingsService.get("branding.theme.active", "classic");
        for (ColorFix fix : THEME_COLOR_FIXES) {
            if (!fix.presetId().equals(activePreset)) continue;
            String current = settingsService.getOrNull(fix.settingKey());
            if (fix.oldDefault().equalsIgnoreCase(current)) {
                updates.put(fix.settingKey(), new SettingsService.SettingUpdate(fix.newDefault(), null));
            }
        }
    }

    /**
     * Issue #22: collapses the 13 legacy preset ids into the 5 canonical ones.
     *
     * Skipped entirely in Custom Mode ({@code branding.theme.mode == "custom"}): a custom
     * installation's colors are deliberate, individual choices, never a legacy preset's unmodified
     * shipped default, so there is nothing safe to compare against or upgrade.
     *
     * Always remaps the active preset id (so the Theme Picker never has to resolve an id that no
     * longer exists). Per color role, light and dark are upgraded INDEPENDENTLY:
     * - light upgrades to the new theme's light default only if its current value still matches
     *   the exact old shipped default for the role's ORIGINAL legacy id (never customized).
     * - dark upgrades to the new theme's dark default only if light ALSO upgrades in this same
     *   pass AND dark is currently empty (never customized). Piggybacking strictly on light's
     *   eligibility means: a dark-only customization (light stock, dark customized) never gets
     *   overwritten; a light-only customization (light customized, dark left empty/auto) leaves
     *   dark alone too, so it keeps auto-deriving from the user's own custom light color instead
     *   of being pinned to an unrelated fixed value; only a role nobody ever touched gets the new,
     *   designed light+dark pair together.
     *
     * An active id that was never one of the 13 built-ins (a real custom preset) is left
     * completely untouched; there is nothing safe to migrate it to.
     */
    private void collectThemeCatalogV2(Map<String, SettingsService.SettingUpdate> updates) {
        String mode = settingsService.get("branding.theme.mode", "preset");
        if (mode != null && "custom".equalsIgnoreCase(mode.trim())) {
            return;
        }

        String oldActiveId = settingsService.get("branding.theme.active", "classic").trim();
        String newActiveId = LEGACY_THEME_ID_MAP.getOrDefault(oldActiveId, oldActiveId);
        if (!newActiveId.equals(oldActiveId)) {
            updates.put("branding.theme.active", new SettingsService.SettingUpdate(newActiveId, null));
        }

        RoleDefaults oldDefaults = LEGACY_THEME_DEFAULTS.get(oldActiveId);
        RoleDefaults newLight = NEW_THEME_LIGHT.get(newActiveId);
        RoleDefaults newDark = NEW_THEME_DARK.get(newActiveId);
        if (oldDefaults == null || newLight == null || newDark == null) {
            return; // unknown/custom active id - nothing to compare against, leave all colors untouched
        }

        for (RoleMapping role : THEME_ROLES) {
            String oldDefaultValue = role.accessor().apply(oldDefaults);
            String currentLight = settingsService.getOrNull(role.lightKey());
            if (!oldDefaultValue.equalsIgnoreCase(currentLight)) {
                continue;
            }
            updates.put(role.lightKey(), new SettingsService.SettingUpdate(role.accessor().apply(newLight), null));

            String currentDark = settingsService.getOrNull(role.darkKey());
            if (currentDark == null || currentDark.isBlank()) {
                updates.put(role.darkKey(), new SettingsService.SettingUpdate(role.accessor().apply(newDark), null));
            }
        }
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
        init("website.mode", "hybrid", "SYSTEM", "Website-Strukturmodus: one-pager | multi-page | hybrid");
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

        // Header layout variant
        init("header.variant", "floating", "BRANDING", "Header-Variante: classic | floating | minimal");

        // Footer layout variant. Default is "minimal" - the layout the footer already had
        // before this setting existed, so existing installations see no visual change.
        init("footer.variant", "minimal", "BRANDING", "Footer-Variante: minimal | multi-column | large-cta");

        // Theme-Presets
        init("branding.theme.mode", "preset", "BRANDING", "Theme-Modus: preset | custom");
        init("branding.theme.active", "classic", "BRANDING", "Aktiv gewähltes Theme-Preset");
        // The 5 built-in presets live in the frontend's themeTemplates.ts and are merged in
        // (mergePresetsWithBuiltins) field-wise over whatever is stored here - this key is only
        // a place to persist genuine custom presets an admin creates, never a second built-in
        // registry to keep in sync by hand (see Issue #20 / #22).
        init("branding.theme.presets", "[]", "BRANDING", "Vom Admin angelegte Custom-Presets als JSON (leer = nur eingebaute Presets)");
        // Farben (CSS Custom Properties) - Classic Indigo (Issue #22), das Default-Theme für
        // frische Installationen (branding.theme.active = "classic" s.u.).
        init("branding.primaryColor",     "#4338CA", "BRANDING", "Primärfarbe (Buttons, Links, Highlights)");
        init("branding.secondaryColor",   "#7C3AED", "BRANDING", "Sekundärfarbe (Akzente, Hover-Effekte)");
        init("branding.accentColor",      "#DB2777", "BRANDING", "Akzentfarbe (CTAs, besondere Elemente)");
        init("branding.backgroundColor",  "#F8FAFC", "BRANDING", "Hintergrundfarbe");
        init("branding.surfaceColor",     "#FFFFFF", "BRANDING", "Oberflächen-Farbe (Cards, Panels)");
        init("branding.textColor",        "#0F172A", "BRANDING", "Textfarbe");
        init("branding.textMutedColor",   "#475569", "BRANDING", "Gedämpfte Textfarbe (Sekundärtext)");

        // Dark-Mode-Overrides für die 6 Basisfarben: das aktuell aktive Theme (gerade erst oben
        // geseedet bzw. bei einer bestehenden Installation bereits vorhanden) definiert eine
        // bewusst gestaltete, eigenständige Dark-Palette (Issue #22) statt sie automatisch aus
        // Light abzuleiten - ein frisch angelegter Key bekommt daher IMMER die Dark-Defaults des
        // tatsächlich aktiven Themes, nie pauschal Classic Indigo (sonst würde z. B. eine
        // bestehende "forest"-Installation, der nur diese Keys fehlen, fälschlich Classic-Indigo-
        // Dark-Farben bekommen). Ein unbekanntes/Custom-Theme bekommt "" (automatisch berechnet),
        // wie jede andere optionale Override-Rolle unten.
        RoleDefaults initialDark = initialDarkDefaults();
        init("branding.primaryColorDark",      initialDark.primary(),    "BRANDING", "Override: Primärfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.secondaryColorDark",    initialDark.secondary(),  "BRANDING", "Override: Sekundärfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.accentColorDark",       initialDark.accent(),     "BRANDING", "Override: Akzentfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.backgroundColorDark",   initialDark.background(), "BRANDING", "Override: Hintergrundfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.surfaceColorDark",      initialDark.surface(),    "BRANDING", "Override: Oberflächenfarbe im Dark Mode (leer = automatisch berechnet)");
        init("branding.textColorDark",         initialDark.text(),       "BRANDING", "Override: Textfarbe im Dark Mode (leer = automatisch berechnet)");

        // Funktionale Rollen (Link/CTA/Fokus) bleiben leer: diese werden bewusst über die
        // bestehende Theme-Engine aus den Farben oben berechnet (siehe themePalette.ts), nie
        // hartkodiert - ein berechneter Default hier würde nur sich selbst duplizieren und bei
        // jeder Resolver-Anpassung stillschweigend veralten.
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
        init("branding.fontHeading",      "Inter, system-ui, sans-serif", "BRANDING", "Überschriften-Schriftart");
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
        init("branding.radiusBase", "10px", "BRANDING", "Standard Border-Radius");
        init("branding.shadowStrength", "medium", "BRANDING", "Schattenstärke: soft | medium | strong");
    }

    /**
     * The dark-color defaults to seed for a brand-new *ColorDark key, based on whichever theme is
     * ALREADY active at seed time (branding.theme.active is init'd above, before these color
     * keys, so it is always already present here - either just-seeded "classic" on a fresh
     * install, or a pre-existing legacy id on an existing one). Never a hardcoded Classic Indigo
     * literal (see call site). Falls back to "" (auto-computed, same sentinel as every other
     * optional override key) for a genuinely unknown/custom active id, since there is no designed
     * palette to seed from.
     */
    private RoleDefaults initialDarkDefaults() {
        String activeId = settingsService.get("branding.theme.active", "classic").trim();
        String canonicalId = LEGACY_THEME_ID_MAP.getOrDefault(activeId, activeId);
        RoleDefaults dark = NEW_THEME_DARK.get(canonicalId);
        return dark != null ? dark : new RoleDefaults("", "", "", "", "", "");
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
