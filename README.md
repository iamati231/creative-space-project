# Creative Space - Schnellstart

## 🚀 Lokaler Start (Docker)

### Voraussetzungen
- Docker Desktop installiert und gestartet
- Git (optional, für Versionskontrolle)

### Setup

```bash
# 1. Ins Projektverzeichnis wechseln
cd creative-space-project

# 2. Environment-Datei prüfen
# Die .env Datei ist bereits im Repository
# Optional: Eigene Werte anpassen

# 3. Services starten
docker compose up --build

# Optional: Im Hintergrund starten
docker compose up -d --build
```

**Wichtig für Docker:**
- Frontend nutzt **nginx** als Reverse Proxy
- API-Calls gehen über `/api` (nicht `http://localhost:8081`)
- nginx leitet `/api` intern an Backend weiter

### Zugriff

Nach erfolgreichem Start:

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8081/api
- **Admin Panel**: http://localhost:3000/admin/login
  - Username: `admin`
  - Password: `changeme123!`
- **Mailpit** (E-Mail Testing): http://localhost:8025
- **PostgreSQL**: `localhost:5432`

### Wichtige Commands

```bash
# Logs anzeigen
docker compose logs -f

# Nur Backend Logs
docker compose logs -f backend

# Nur Frontend Logs
docker compose logs -f frontend

# Services stoppen
docker compose down

# Services stoppen + Datenbank löschen
docker compose down -v

# Services neu bauen
docker compose up --build
```

## 🔧 Lokaler Entwicklungsstart (ohne Docker)

### Backend

```bash
cd backend/creative-space-backend

# Mit Dev-Profil starten
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev

# Oder als JAR
./mvnw clean package -DskipTests
java -jar target/creative-space-backend-0.0.1-SNAPSHOT.jar --spring.profiles.active=dev
```

Backend läuft auf: http://localhost:8081

### Frontend

```bash
cd frontend

# Dependencies installieren
yarn install

# Development Server starten
yarn start
```

Frontend läuft auf: http://localhost:3000

### PostgreSQL (lokal)

```bash
# Docker nur für PostgreSQL
docker run -d \
  --name creativespace-db \
  -e POSTGRES_DB=creativespace \
  -e POSTGRES_USER=csuser \
  -e POSTGRES_PASSWORD=cspass123 \
  -p 5432:5432 \
  postgres:16-alpine
```

## 🐛 Troubleshooting

### "Port already in use"

```bash
# Welcher Prozess nutzt Port 3000?
lsof -i :3000

# Oder Port 8081?
lsof -i :8081

# Port freigeben (Prozess killen)
kill -9 <PID>
```

### Backend startet nicht

```bash
# Logs prüfen
docker compose logs backend

# Häufige Ursachen:
# - PostgreSQL nicht erreichbar → Warte 30 Sekunden
# - Falsche DB-Credentials in .env
# - Port 8081 bereits belegt
```

### Frontend zeigt "502 Bad Gateway"

```bash
# Backend-Status prüfen
curl http://localhost:8081/actuator/health

# Oder
docker compose ps
```

### Datenbank-Probleme

```bash
# Datenbank komplett zurücksetzen
docker compose down -v
docker compose up -d

# PostgreSQL-Logs
docker compose logs postgres
```

### Docker Build schlägt fehl

```bash
# Cache löschen und neu bauen
docker compose down
docker compose build --no-cache
docker compose up
```

## 📝 Wichtige Dateien

| Datei | Zweck |
|-------|-------|
| `.env` | Lokale Environment-Variablen (nicht committen!) |
| `.env.example` | Template für .env (committen) |
| `docker-compose.yml` | Docker Services Konfiguration |
| `backend/creative-space-backend/src/main/resources/application.properties` | Backend Hauptkonfiguration |
| `backend/creative-space-backend/src/main/resources/application-dev.properties` | Backend Dev-Profil |
| `backend/creative-space-backend/src/main/resources/application-prod.properties` | Backend Prod-Profil |

## 🔐 Sicherheitshinweise

### Für Produktion UNBEDINGT ändern:

1. **JWT_SECRET** - Neues Secret generieren:
   ```bash
   openssl rand -base64 32
   ```

2. **DB_PASSWORD** - Sicheres Passwort setzen

3. **ADMIN_PASSWORD** - Starkes Passwort verwenden

4. **CORS_ORIGINS** - Nur echte Domain:
   ```env
   CORS_ORIGINS=https://deine-domain.de
   ```

5. **DeepL API Key** - Eigenen Key verwenden

## 📚 Weitere Dokumentation

- [DOCKER_SETUP.md](DOCKER_SETUP.md) - Detaillierte Docker-Anleitung
- [DOCKER_TROUBLESHOOTING.md](DOCKER_TROUBLESHOOTING.md) - Fehleranalyse
- [DEPLOYMENT.md](DEPLOYMENT.md) - Deployment-Guide
