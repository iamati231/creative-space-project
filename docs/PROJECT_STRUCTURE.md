# Projekt-Struktur

## 📁 Zielstruktur (bereinigt)

```text
creative-space-project/
├── backend/
│   └── creative-space-backend/
│       ├── src/main/java/de/creativespace/backend/
│       │   ├── auth/
│       │   ├── assets/
│       │   ├── config/
│       │   ├── contact/
│       │   ├── notification/
│       │   ├── settings/
│       │   └── translations/
│       ├── src/main/resources/
│       │   ├── application.properties
│       │   ├── application-dev.properties
│       │   ├── application-prod.properties
│       │   ├── db/migration/
│       │   └── templates/mail/
│       ├── src/test/
│       ├── Dockerfile
│       ├── pom.xml
│       └── mvnw
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── services/
│   │   ├── i18n.js
│   │   └── setupProxy.js
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── yarn.lock
├── docs/
│   ├── DATABASE.md
│   ├── DEPLOYMENT.md
│   ├── DOCKER_SETUP.md
│   ├── PROJECT_STRUCTURE.md
│   ├── README.md
│   └── TROUBLESHOOTING.md
├── .env.example
├── docker-compose.yml
├── docker-build.sh
└── README.md
```

## 🧭 Verantwortlichkeiten

- **Backend (`/backend/creative-space-backend`)**
  - Business-Logik, Auth, Persistenz, Mail, Übersetzungen, Uploads.
- **Frontend (`/frontend`)**
  - UI, Admin-Panel, API-Anbindung, i18n-Rendering.
- **Dokumentation (`/docs`)**
  - Betriebs- und Architekturwissen zentral gebündelt.

## 🔌 Ports & Laufzeit

- Frontend extern: `3000`
- Backend extern: `8080`
- PostgreSQL extern: `5432`
- Mailpit: `1025` (SMTP), `8025` (Web)

Hinweis: nginx im Frontend-Container läuft intern weiterhin auf Port `80`; Docker mapped `3000 -> 80`.

## 🧹 Bereinigungsregeln

1. Keine IDE-Artefakte im Repository (`.idea`, `*.iml`).
2. Keine Build-Artefakte committen (`target/`, `node_modules/`, `build/`).
3. Keine doppelten Proxy-Konfigurationen im Frontend (eine Quelle der Wahrheit).
4. Änderungen an Setup/Ports immer gleichzeitig in:
   - `docker-compose.yml`
   - `.env.example`
   - `README.md` / `docs/*`

## ✅ Ergebnis

Die Struktur ist jetzt auf Wiederverwendung ausgelegt: klare Trennung von Runtime-Konfiguration, Fachlogik und Dokumentation sowie reduzierte Redundanz in Konfiguration und Tooling.
