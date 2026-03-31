# Creative Space - Docker Setup

## 🚀 Schnellstart

### Voraussetzungen
- Docker (>= 20.10)
- Docker Compose (>= 2.0)

### Lokales Setup starten

1. **Environment-Datei vorbereiten:**
   ```bash
   cp .env.example .env
   # Optional: Passe die Werte in .env an
   ```

2. **Services starten:**
   ```bash
   docker compose up -d
   ```

3. **Anwendung öffnen:**
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:8080/api
   - Mailpit Web UI: http://localhost:8025
   - PostgreSQL: localhost:5432

4. **Admin Login:**
   - URL: http://localhost:3000/admin/login
   - Username: `admin` (konfigurierbar in .env)
   - Password: `changeme123!` (konfigurierbar in .env)

## 📦 Services

### Frontend (React + nginx)
- **Port:** 3000
- **Container Name:** creative-space-frontend
- **Build:** Multi-stage (Node.js → nginx)
- **API Proxy:** Requests zu `/api/*` werden an Backend weitergeleitet

### Backend (Spring Boot)
- **Port:** 8080
- **Container Name:** creative-space-backend
- **Profile:** prod (mit PostgreSQL)
- **Health Check:** `/actuator/health`

### PostgreSQL
- **Port:** 5432
- **Container Name:** creative-space-postgres
- **Version:** 16-alpine
- **Volume:** `creative-space-postgres-data`
- **Default DB:** `creativespace`
- **Default User:** `csuser`

### Mailpit (Mail Catcher)
- **SMTP Port:** 1025
- **Web UI Port:** 8025
- **Container Name:** creative-space-mailpit
- **Web UI:** http://localhost:8025

## 🔧 Konfiguration

### Environment-Variablen (.env)

#### Datenbank
```env
DB_NAME=creativespace
DB_USER=csuser
DB_PASSWORD=cspass123
```

#### Ports
```env
FRONTEND_PORT=3000
BACKEND_PORT=8080
POSTGRES_PORT=5432
MAILPIT_SMTP_PORT=1025
MAILPIT_WEB_PORT=8025
```

#### CORS
```env
CORS_ORIGINS=http://localhost:3000,http://localhost:8080
```

#### JWT
```env
JWT_SECRET=Y2hhbmdlbWUtcGxlYXNlLXRoaXMtaXMtbm90LXNlY3VyZS1pbi1wcm9k
JWT_EXPIRATION=86400000
```

#### Admin Account
```env
ADMIN_USERNAME=admin
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=changeme123!
```

#### E-Mail
```env
MAIL_TO=admin@example.com
MAIL_SENDER=noreply@creativespace.de
```

#### DeepL API (Optional)
```env
DEEPL_API_KEY=your-deepl-api-key-here
```

## 📝 Wichtige Commands

### Services starten
```bash
docker compose up -d
```

### Logs anzeigen
```bash
# Alle Services
docker compose logs -f

# Nur Backend
docker compose logs -f backend

# Nur Frontend
docker compose logs -f frontend
```

### Services stoppen
```bash
docker compose down
```

### Services neu bauen
```bash
docker compose up -d --build
```

### Datenbank zurücksetzen
```bash
docker compose down -v  # Löscht auch Volumes!
docker compose up -d
```

### In Container einloggen
```bash
# Backend
docker exec -it creative-space-backend sh

# PostgreSQL
docker exec -it creative-space-postgres psql -U csuser -d creativespace
```

## 🔍 Troubleshooting

### Backend startet nicht
```bash
# Logs prüfen
docker compose logs backend

# Häufige Probleme:
# - DB_PASSWORD nicht gesetzt
# - PostgreSQL noch nicht bereit → Warte 30 Sekunden
```

### Frontend zeigt 502 Bad Gateway
```bash
# Backend Health Check prüfen
curl http://localhost:8080/actuator/health

# Backend Logs prüfen
docker compose logs backend
```

### Datenbank-Verbindungsfehler
```bash
# PostgreSQL Status prüfen
docker compose ps postgres

# PostgreSQL Logs
docker compose logs postgres
```

### Port bereits belegt
```bash
# Welcher Prozess nutzt Port 3000?
lsof -i :3000

# Oder anderen Port in .env setzen:
FRONTEND_PORT=3001
```

## 🏗️ Architektur

```
┌─────────────────┐
│   Browser       │
└────────┬────────┘
         │ :3000
         ↓
┌─────────────────┐      ┌──────────────┐
│   Frontend      │─────→│   Backend    │
│   (nginx)       │ :8080│ (Spring Boot)│
└─────────────────┘      └──────┬───────┘
                                │
                    ┌───────────┴────────┐
                    ↓                    ↓
            ┌───────────────┐   ┌──────────────┐
            │  PostgreSQL   │   │   Mailpit    │
            │    :5432      │   │ :1025 / :8025│
            └───────────────┘   └──────────────┘
```

## 🔐 Sicherheitshinweise

### Für Produktion UNBEDINGT ändern:
1. **JWT_SECRET:** Neues Secret generieren
   ```bash
   openssl rand -base64 32
   ```

2. **DB_PASSWORD:** Sicheres Passwort verwenden

3. **ADMIN_PASSWORD:** Starkes Passwort setzen

4. **CORS_ORIGINS:** Nur echte Domain eintragen
   ```env
   CORS_ORIGINS=https://deine-domain.de
   ```

5. **Mail-Konfiguration:** Echten SMTP-Server konfigurieren

## 📚 Weitere Informationen

- [Spring Boot Dokumentation](https://spring.io/projects/spring-boot)
- [React Dokumentation](https://react.dev/)
- [PostgreSQL Dokumentation](https://www.postgresql.org/docs/)
- [nginx Dokumentation](https://nginx.org/en/docs/)
