# Creative Space

Eine moderne, mehrsprachige Web-Anwendung mit dynamischem Content Management System.

## 🚀 Schnellstart

### Docker Compose (Empfohlen)

```bash
# 1. Repository klonen
git clone <repo-url>
cd creative-space-project

# 2. Services starten
docker compose up --build

# 3. Im Browser öffnen
# Frontend: http://localhost:3000
# Admin: http://localhost:3000/admin/login
```

**Standard Login:**
- Username: `admin`
- Password: `changeme123!`

### Lokale Entwicklung

**Backend (Spring Boot):**
```bash
cd backend/creative-space-backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
# Läuft auf: http://localhost:8080
```

**Frontend (React):**
```bash
cd frontend
yarn install
yarn start
# Läuft auf: http://localhost:3000
```

## 🎯 Features

- ✅ **Mehrsprachigkeit** (Deutsch ↔ Englisch)
- ✅ **Dynamisches Branding** (Logo, Favicon, Colors)
- ✅ **Content Management** (Admin Panel)
- ✅ **Auto-Translate** (DeepL API Integration)
- ✅ **JWT Authentication**
- ✅ **Rate Limiting** (Bucket4j)
- ✅ **PostgreSQL** mit Flyway Migrations
- ✅ **Docker** ready

## 📚 Dokumentation

Vollständige Dokumentation findest du im [`/docs`](docs/) Ordner:

- 📖 [Projekt-Struktur](docs/PROJECT_STRUCTURE.md)
- 🐳 [Docker Setup](docs/DOCKER_SETUP.md)
- 🗄️ [Datenbank-Konfiguration](docs/DATABASE.md)
- 🚀 [Deployment-Guide](docs/DEPLOYMENT.md)
- 🔧 [Troubleshooting](docs/TROUBLESHOOTING.md)

## 🛠️ Technologie-Stack

**Backend:**
- Spring Boot 3 (Java 21)
- PostgreSQL 16
- Flyway (Migrations)
- JWT Security
- Bucket4j (Rate Limiting)

**Frontend:**
- React 18
- TailwindCSS
- react-i18next (Mehrsprachigkeit)
- Context API (State Management)
- nginx (Production)

**Infrastructure:**
- Docker & Docker Compose
- Mailpit (Mail Testing)

## 🔐 Wichtige URLs

| Service | URL | Beschreibung |
|---------|-----|-------------|
| **Frontend** | http://localhost:3000 | Hauptseite |
| **Admin Panel** | http://localhost:3000/admin/login | CMS Dashboard |
| **Backend API** | http://localhost:8080/api | REST API |
| **Mailpit** | http://localhost:8025 | E-Mail Testing |
| **PostgreSQL** | localhost:5432 | Datenbank |

## 📝 Admin Panel

Nach dem Login hast du Zugriff auf:

- **Dashboard** - Übersicht
- **Branding** - Logo, Favicon, Farben
- **Content** - Texte & Inhalte
- **Settings** - Site Title, Description, etc.
- **Translations** - Mehrsprachige Inhalte (mit DeepL Auto-Translate)

## 🐛 Probleme?

Bei Problemen:
1. Prüfe die [Troubleshooting-Seite](docs/TROUBLESHOOTING.md)
2. Logs ansehen: `docker compose logs -f`
3. Services neu starten: `docker compose restart`

## 📄 Lizenz

[Deine Lizenz hier]
