# Projekt-Struktur

## 📁 Verzeichnis-Übersicht

```
creative-space-project/
├── backend/
│   └── creative-space-backend/
│       ├── src/
│       │   ├── main/
│       │   │   ├── java/de/creativespace/backend/
│       │   │   │   ├── auth/              # JWT Authentication
│       │   │   │   ├── assets/            # File Upload/Download
│       │   │   │   ├── config/            # CORS, Security, Rate Limiting
│       │   │   │   ├── settings/          # Dynamic Settings System
│       │   │   │   └── translations/      # i18n System + DeepL
│       │   │   └── resources/
│       │   │       ├── application.properties         # Hauptkonfiguration
│       │   │       ├── application-dev.properties     # Development
│       │   │       ├── application-prod.properties    # Production
│       │   │       └── db/migration/                  # Flyway Migrations
│       │   └── test/
│       ├── Dockerfile
│       ├── pom.xml
│       └── .dockerignore
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   │   ├── admin/             # Admin Dashboard
│   │   │   │   ├── AdminDashboard.jsx
│   │   │   │   ├── SettingsEditor.jsx
│   │   │   │   ├── ContentEditor.jsx
│   │   │   │   ├── BrandingSettings.jsx
│   │   │   │   └── TranslationsManager.jsx
│   │   │   └── ui/                # shadcn UI Components
│   │   ├── context/
│   │   │   ├── AuthContext.js     # Authentication State
│   │   │   ├── ThemeContext.js    # Dynamic Branding
│   │   │   └── ContentContext.js  # Dynamic Content
│   │   ├── services/
│   │   │   └── api.js             # Backend API Calls
│   │   ├── i18n.js                # i18next Configuration
│   │   ├── App.js
│   │   └── index.js
│   ├── Dockerfile
│   ├── nginx.conf                 # Production nginx Config
│   ├── package.json
│   ├── yarn.lock
│   └── .dockerignore
│
├── uploads/                       # User-uploaded files (persistent)
│
├── .env                          # Local environment (nicht committen!)
├── .env.example                  # Environment template
├── docker-compose.yml            # Docker Services
├── .dockerignore                 # Global Docker ignore
├── README.md                     # Projekt-Dokumentation
├── DOCKER_SETUP.md              # Docker-Anleitung
├── DOCKER_TROUBLESHOOTING.md    # Fehleranalyse
└── DEPLOYMENT.md                # Deployment-Guide
```

## 🎯 Wichtige Komponenten

### Backend (Spring Boot)

#### Module

| Modul | Beschreibung | Endpoints |
|-------|-------------|-----------|
| **auth** | JWT Authentication & Authorization | `/api/auth/login`, `/api/auth/register` |
| **assets** | File Upload (Logo, Favicon) | `/api/admin/assets/upload` |
| **config** | CORS, Security, Rate Limiting, i18n | - |
| **settings** | Dynamic Settings Management | `/api/admin/settings/*` |
| **translations** | i18n System + DeepL Integration | `/api/admin/translations/*` |

#### Konfigurationsprofile

| Profil | Verwendung | Aktivierung |
|--------|------------|-------------|
| **dev** | Lokale Entwicklung | `--spring.profiles.active=dev` |
| **prod** | Produktion / Docker | `SPRING_PROFILES_ACTIVE=prod` |

#### Datenbank-Migrationen

| Version | Beschreibung |
|---------|-------------|
| V1 | Initial Schema (Users, Assets) |
| V2 | Auth System (JWT, Roles) |
| V3 | Translations System (Languages, Translations) |
| V4 | Auto-Translate Flag |

### Frontend (React)

#### Admin Dashboard

| Component | Funktion |
|-----------|----------|
| **AdminDashboard** | Haupt-Dashboard |
| **SettingsEditor** | Einstellungen verwalten |
| **ContentEditor** | Content Management |
| **BrandingSettings** | Logo, Farben, Favicon |
| **TranslationsManager** | i18n + DeepL Auto-Translate |

#### Context Provider

| Context | Zweck |
|---------|-------|
| **AuthContext** | Login-State, Token Management |
| **ThemeContext** | Dynamic CSS Variables (Branding) |
| **ContentContext** | CMS Content Loading |

#### i18n System

- Framework: `react-i18next`
- Sprachen: Deutsch, Englisch (erweiterbar)
- Admin-managed über Backend
- Auto-Translate via DeepL API

### Docker Services

| Service | Image | Port | Beschreibung |
|---------|-------|------|-------------|
| **postgres** | postgres:16-alpine | 5432 | PostgreSQL Datenbank |
| **mailpit** | axllent/mailpit | 1025, 8025 | Mail Catcher (Dev) |
| **backend** | (custom) | 8081 | Spring Boot API |
| **frontend** | (custom) | 3000 | React + nginx |

## 🔧 Technologie-Stack

### Backend
- **Framework**: Spring Boot 3
- **Java**: 21 LTS
- **Build Tool**: Maven
- **Database**: PostgreSQL
- **Migration**: Flyway
- **Security**: JWT, Spring Security
- **Rate Limiting**: Bucket4j
- **API Documentation**: (geplant: Swagger/OpenAPI)

### Frontend
- **Framework**: React 18
- **Styling**: TailwindCSS
- **UI Library**: shadcn/ui
- **State Management**: Context API
- **i18n**: react-i18next
- **Build Tool**: Yarn + react-scripts
- **Production Server**: nginx

### Infrastructure
- **Containerization**: Docker + Docker Compose
- **Database**: PostgreSQL 16
- **Mail Testing**: Mailpit
- **Reverse Proxy**: nginx

## 📊 Datenbank-Schema

### Core Tables

```sql
-- Users & Auth
users (id, username, email, password_hash, role, ...)

-- Settings System
settings (id, category, setting_key, setting_value, description, type, ...)

-- i18n System
languages (code, name, native_name, is_active, is_default)
translations (id, language_code, trans_key, translation_value, is_auto_translated, ...)

-- Assets
assets (id, type, filename, content_type, data, ...)
```

## 🔐 Environment-Variablen

### Pflichtfelder

| Variable | Beschreibung | Beispiel |
|----------|-------------|----------|
| `DB_NAME` | PostgreSQL Datenbank | `creativespace` |
| `DB_USER` | DB Benutzer | `csuser` |
| `DB_PASSWORD` | DB Passwort | `***` |
| `JWT_SECRET` | JWT Signing Key (Base64) | `***` |
| `ADMIN_USERNAME` | Initial Admin | `admin` |
| `ADMIN_PASSWORD` | Initial Admin Passwort | `***` |

### Optional

| Variable | Beschreibung | Default |
|----------|-------------|---------|
| `DEEPL_API_KEY` | DeepL Auto-Translate | - |
| `MAIL_TO` | Kontaktformular Empfänger | - |
| `MAIL_SENDER` | E-Mail Absender | - |
| `UPLOAD_DIR` | Upload-Verzeichnis | `/app/uploads` |

## 📝 Naming Conventions

### Backend (Java)

- **Packages**: lowercase, singular (`auth`, `settings`)
- **Classes**: PascalCase (`TranslationService`)
- **Methods**: camelCase (`autoTranslate()`)
- **Constants**: UPPER_SNAKE_CASE (`JWT_SECRET`)

### Frontend (React)

- **Components**: PascalCase (`TranslationsManager.jsx`)
- **Hooks**: camelCase with `use` prefix (`useAuth`)
- **Utils**: camelCase (`api.js`)
- **CSS Classes**: kebab-case (`admin-dashboard`)

### Database

- **Tables**: lowercase, plural (`translations`, `settings`)
- **Columns**: snake_case (`is_auto_translated`)

## 🚀 Entwicklungs-Workflow

1. **Feature entwickeln**
   - Backend: Controller → Service → Repository
   - Frontend: Component → API Call → Context Update

2. **Testen**
   - Backend: Unit Tests (JUnit)
   - Frontend: Manual Testing
   - Integration: docker-compose

3. **Migration**
   - Bei DB-Änderungen: Flyway Migration erstellen
   - Versionierung: V{nummer}__{beschreibung}.sql

4. **Deployment**
   - Docker Images bauen
   - Environment anpassen
   - docker-compose up

## 📚 Weitere Ressourcen

- [Spring Boot Docs](https://spring.io/projects/spring-boot)
- [React Docs](https://react.dev/)
- [TailwindCSS Docs](https://tailwindcss.com/)
- [shadcn/ui](https://ui.shadcn.com/)
- [PostgreSQL Docs](https://www.postgresql.org/docs/)
