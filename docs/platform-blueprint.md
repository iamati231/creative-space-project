# Plattform-Blueprint (v2) – Fokus auf KMU-Weblösungen

## 1) Klare Produktidee (Scope)

Diese Plattform ist **nicht für „alles“** gedacht. Sie zielt auf eine klar definierte Klasse von Anwendungen:

1. **Unternehmenswebseiten mit CMS-Funktionen** (Inhalte, Navigation, Medien)
2. **Kontakt- und Buchungsanfragen** (Formulare, Upload, Benachrichtigungen)
3. **Kleine Kundenportale** (Login, Rollen, einfache Self-Service-Funktionen)
4. **Admin-Backends** zur Pflege von Inhalten, Nutzern, Formularen und Einstellungen
5. **Einfache SaaS-Lösungen für KMU** mit begrenzter Domänenkomplexität

> Nicht im initialen Scope: voll-dynamische No-Code-Workflow-Engine, frei modellierbare Datenbank zur Laufzeit, komplexe Enterprise-Mandanten- und Rechte-Matrix.

---

## 2) Zielarchitektur in 5 Schichten

### A. Core Platform
Wiederverwendbare Basisdienste:
- Authentifizierung
- Benutzer, Rollen, Rechte
- Formular-Framework + Validierung
- E-Mail/Benachrichtigung
- Datei-Upload
- Content-Basis (Seiten/Blöcke/Medien)
- Konfiguration + Feature Flags
- Logging + Audit
- API-Grundstruktur + Fehlerstandard

### B. Business Modules
Fachmodule (aktivierbar je Projekt):
- Contact
- Booking
- CMS / Blog / FAQ
- Customer Portal
- Dashboard / Reports (lightweight)

### C. Frontend Foundation
- Design-System (Tokens, Komponenten, States)
- Layout-System (Public, Authenticated, Admin)
- Zentrale API-Schicht
- Gemeinsame Formularlogik
- Konsistentes Routing-Konzept

### D. Project Customization Layer
- Branding (Logo, Farben, Schrift, Domain)
- Inhalte und Navigation
- kundenspezifische Formulare und Regeln
- Integrationskonfiguration (z. B. CRM, Newsletter)

### E. Operations Layer
- Docker / Containerisierung
- CI/CD-Pipeline
- Umgebungsprofile
- DB-Migrationen
- Monitoring / Alerting
- Backups / Secrets Management

---

## 3) Core vs. kundenspezifisch (harte Trennlinie)

## Core (stabil, wiederverwendbar)
- Security, Rollenmodell, Logging, Mail, File-Handling, Config-Engine
- Standardisierte APIs und Basiskomponenten im Frontend

## Projektspezifisch (variabel)
- Branding und Inhalte
- spezifische Felder/Regeln pro Formular
- spezifische Entitäten für Kundenprozesse
- externe Schnittstellen je Kunde

**Regel:** Änderungen im Kundenscope dürfen Core-Code nur in klar definierten Extension-Points berühren.

---

## 4) Konfiguration statt Hardcoding (mit Grenzen)

Konfigurierbar machen, was typischerweise je Projekt variiert:
- Theme, Logos, Texte, Navigation
- aktivierte Module
- Formularfelder + Empfänger
- Feature Flags
- Integrations-Endpunkte und Credentials (via Secrets)

Nicht künstlich dynamisieren:
- sicherheitskritische Kernabläufe
- Domänenlogik, die Stabilität/Typisierung braucht

**Leitprinzip:** „Konfigurierbar, wo es wiederkehrend Nutzen stiftet – ansonsten klarer Code.“

---

## 5) Modulare Struktur (Domain-first)

### Backend (Spring Boot)
Feature-orientiert statt nur technisch:
- `modules/auth`
- `modules/users`
- `modules/content`
- `modules/contact`
- `modules/bookings`
- `modules/settings`
- `modules/notifications`

Jedes Modul kapselt:
- API
- Service
- Persistenz
- Mapping/Validation
- Tests

### Frontend (React)
- `core/` (api-client, auth, layout primitives)
- `design-system/` (UI-Bausteine)
- `features/*` (kontakt, buchung, cms, portal)
- `project-config/` (branding, nav, toggles)

Keine Kundenkopien von Komponenten; stattdessen Parametrisierung über Konfiguration.

---

## 6) Mandantenstrategie (früh festlegen)

### Empfehlung für den Start
**Template-basierte Multi-Projekt-Strategie (separate Deployments pro Kunde)**

Warum:
- geringere Komplexität
- schnellerer Go-Live
- einfacher zu debuggen

Multi-Tenancy erst einführen, wenn:
- mindestens 8–12 aktive Kundenprojekte vorhanden sind
- hoher Wartungsdruck durch viele Einzeldeployments entsteht

---

## 7) Datenmodell-Prinzip

Kein „Everything-is-dynamic“-Ansatz.

- **Generische Bausteine:** Content-Blocks, Form-Definitions, Feature Flags
- **Klare Domänenmodelle:** Buchung, Kontakt, Benutzer, Rechnung etc.

So bleibt Typsicherheit erhalten und der Code wartbar.

---

## 8) Security-by-Design (ab Sprint 1)

Pflichtbestandteile:
- Authentication + Authorization
- Rollen-/Rechtemodell
- Input-Validierung serverseitig
- XSS/CSRF/Injection-Schutz
- sichere Dateiupload-Validierung
- Audit-Logging sicherheitsrelevanter Aktionen
- Secret-Handling außerhalb des Quellcodes

---

## 9) Admin-Bereich als Produktivitätshebel

Der Admin-Bereich muss ohne Codeänderung pflegbar machen:
- Inhalte
- Navigation
- Benutzer/Rollen
- Formulare
- Medien
- Benachrichtigungen
- Feature-Aktivierung
- systemweite Einstellungen

Ohne diesen Bereich sinkt die Wiederverwendbarkeit drastisch.

---

## 10) White-Label-Standard

White-Label muss explizit unterstützt werden:
- Theme-System (Farben, Typografie, Abstände)
- Logos/Favicons
- Layout-Varianten
- Domain-/Mandanten-Mapping
- E-Mail-Templates
- rechtliche Seiten (Impressum/Datenschutz)

---

## 11) Integrationsstrategie

Externe Dienste über Connector-/Adapter-Schicht:
- CRM
- Newsletter
- Payment
- Kalender
- ERP
- Storage
- Mail Provider

Regeln:
- externe API-Logik nicht quer im Code verteilen
- einheitliche Fehlerbehandlung + Retry-Konzept
- Monitoring für Integrationen

---

## 12) Betrieb, Qualität, Dokumentation

## Betrieb
- Docker
- CI/CD mit Umgebungsparametern
- Migrationen
- Observability (Logs, Metrics, Alerts)

## Testing
- Unit-Tests (Core)
- Integrationstests (APIs + Security)
- Frontend-Komponententests
- E2E für kritische Flows (Login, Form-Submit, Rollen)

## Dokumentation
- Architektur
- Modulverträge
- Konfigurationsschema
- Setup + Deploy
- Erweiterungspunkte

---

## 13) Umsetzungsplan (ohne Over-Engineering)

### Phase 1 (0–6 Wochen)
- Starter-Template stabilisieren
- Core Security + Users/Roles + Contact + Content-Basis
- White-Label-Grundlagen
- Docker + CI-Basics

### Phase 2 (6–12 Wochen)
- Booking + Blog/FAQ Modul
- Admin-Bereich für Inhalte/Formulare/Features
- Connector-Framework (z. B. CRM + Mail)

### Phase 3 (ab 12 Wochen)
- Kundenportal-Module
- erweiterte Observability
- Entscheidungsvorlage: Multi-Tenant ja/nein

---

## 14) Bereits im Code vorhanden (aktueller Stand)

- Backend-Endpunkt für Plattformprofil: `GET /api/platform/profile`
- Profilkonfiguration als JSON-Datei (`default-profile.json`)
- Frontend lädt Profil via API-Service und rendert Modulübersicht

Diese Bausteine sind ein sinnvoller Einstieg, müssen aber in die oben beschriebene Produkt- und Modulstrategie überführt werden.
