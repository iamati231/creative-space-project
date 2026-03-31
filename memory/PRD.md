# CreativeSpace CMS – PRD

## Ursprüngliches Problem-Statement
Java Spring Boot 4+ Backend + React Frontend CMS / White-Label-Platform.
Neue Features: Live Preview Editor, Drag & Drop Page Builder, Theme Presets + Custom Mode.

## Tech Stack
- **Backend:** Java Spring Boot, PostgreSQL, Flyway, Spring Security (JWT)
- **Frontend:** React, React Router, i18next, AOS, Tailwind-ähnlich
- **Deployment:** Docker + docker-compose (inkl. Mailpit, PostgreSQL)
- **Hinweis:** Emergent-Umgebung unterstützt kein Java – Deployment nur auf eigenem Server via Docker

## Architektur
```
/app/
├── backend/creative-space-backend/   # Java Spring Boot
│   ├── src/main/java/...             # Controller, Service, Seeder
│   └── Dockerfile                   # Multi-Stage: Eclipse Temurin 21 JDK → JRE
├── frontend/                         # React
│   ├── src/components/admin/         # Admin Panel Komponenten
│   ├── src/context/                  # ThemeContext, ContentContext, SettingsContext
│   └── Dockerfile + nginx.conf       # Prod: Build → nginx
├── docker-compose.yml                # Postgres, Mailpit, Backend, Frontend
└── .env.example                      # Template für alle Env Vars
```

## Was wurde implementiert (Stand: 2026-03)

### Neu hinzugefügt
- **LivePreview.jsx + CSS** – Split-Screen Editor (Admin links, iframe rechts)
  - Device-Switcher: Desktop / Tablet / Mobil
  - Theme-Tab: Preset-Karten mit Sofort-Vorschau (direktes CSS-Var-Injection in iframe)
  - Farben-Tab: Color-Picker + Text + Sofort-Apply
  - Inhalt-Tab: Schnellbearbeitung von Hero, Über uns, Kontakt
  - Route: `/admin/live-preview` (Protected)
- **PageBuilder.jsx + CSS** – Drag & Drop Seiten-Editor
  - HTML5 native Drag & Drop (kein externe Library)
  - Blöcke: Hero, Über uns, Leistungen, Portfolio, Blog, Kontakt
  - Toggle sichtbar/versteckt pro Block
  - Miniatur-Browser-Vorschau rechts
  - Speichert `content.page.blockOrder` via Admin-Settings-API
  - Route: `/admin/page-builder` (Protected)

### Geändert
- **App.js** – Neue Routes + dynamisches MainSite (liest `blockOrder` aus ContentContext)
- **ContentContext.js** – `blockOrder` zu `buildContent()` hinzugefügt
- **AdminLayout.jsx** – "Editor Tools" Sektion mit Live Preview + Page Builder Nav-Items
- **AdminLayout.css** – `.nav-section-label` Styles
- **SettingsSeeder.java** – `content.page.blockOrder` Default-Wert hinzugefügt

## Prioritärer Backlog (nicht umgesetzt)
- P0: Theme Presets UI in BrandingSettings visuell verbessern (Karten mit Mini-Mockup)
- P1: Inline Editing (Klick auf Website-Element → direkt bearbeiten)
- P1: Responsive Preview im Live Preview (Desktop/Tablet/Mobile iframe-Größe)
- P2: Media Library (zentrale Medienverwaltung)
- P2: Draft/Publish System für Content und Blog
- P3: Audit Log
- P3: Multi-Tenant Vorbereitung (project_id)
- P3: SEO Modul (Meta, OG Tags, Sitemap)
- P3: Contact Inbox im Admin
