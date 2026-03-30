# Datenbank-Konfiguration

## PostgreSQL Setup

### Standard-Credentials (Development)

```
Host:     localhost
Port:     5432
Database: creativespace
User:     csuser
Password: cspass123
```

### Verbindung testen

```bash
# Direkt via psql (wenn PostgreSQL Client installiert)
psql -h localhost -p 5432 -U csuser -d creativespace

# Via Docker Container
docker compose exec postgres psql -U csuser -d creativespace

# Via pgAdmin oder DBeaver
Host: localhost
Port: 5432
Database: creativespace
Username: csuser
Password: cspass123
```

## Wo wird das Passwort verwendet?

### 1. `.env` Datei (Root-Verzeichnis)
```env
DB_NAME=creativespace
DB_USER=csuser
DB_PASSWORD=cspass123
```

Diese Werte werden von `docker-compose.yml` verwendet.

### 2. `docker-compose.yml`
```yaml
postgres:
  environment:
    POSTGRES_DB: ${DB_NAME}
    POSTGRES_USER: ${DB_USER}
    POSTGRES_PASSWORD: ${DB_PASSWORD}

backend:
  environment:
    SPRING_DATASOURCE_URL: jdbc:postgresql://postgres:5432/${DB_NAME}
    SPRING_DATASOURCE_USERNAME: ${DB_USER}
    SPRING_DATASOURCE_PASSWORD: ${DB_PASSWORD}
```

### 3. Lokale Entwicklung (ohne Docker)

Für lokale Entwicklung ohne Docker muss PostgreSQL manuell installiert sein.

**Backend `application-dev.properties`:**
```properties
spring.datasource.url=jdbc:postgresql://localhost:5432/creativespace
spring.datasource.username=csuser
spring.datasource.password=cspass123
```

## Passwort ändern

### Für Docker:

1. `.env` bearbeiten:
```env
DB_PASSWORD=neues_sicheres_passwort
```

2. Container neu starten:
```bash
docker compose down -v  # -v löscht alte Datenbank!
docker compose up --build
```

### Für Produktion:

**WICHTIG:** Niemals Standard-Passwörter verwenden!

```env
DB_PASSWORD=sehr_sicheres_produktions_passwort_123!@#
```

## Datenbank zurücksetzen

```bash
# Alle Container stoppen und Volumes löschen
docker compose down -v

# Neu starten
docker compose up --build
```

**⚠️ ACHTUNG:** `-v` löscht alle Daten in der Datenbank!

## Migrations (Flyway)

Beim ersten Start führt Flyway automatisch alle Migrationen aus:

```
V1__init.sql                      # Users, Assets
V2__auth.sql                      # JWT, Roles
V3__translations.sql              # i18n System
V4__add_auto_translated_column.sql # DeepL Flag
```

Die Migrations befinden sich in:
```
backend/creative-space-backend/src/main/resources/db/migration/
```

## Häufige Probleme

### "Connection refused" / "Connection timeout"

**Ursache:** PostgreSQL noch nicht gestartet

**Lösung:** 
```bash
# Status prüfen
docker compose ps

# PostgreSQL Logs
docker compose logs postgres

# Warten bis "database system is ready to accept connections"
```

### "password authentication failed"

**Ursache:** Passwort in `.env` stimmt nicht

**Lösung:**
1. `.env` korrigieren
2. `docker compose down -v`
3. `docker compose up --build`

### Backend startet nicht - DB-Fehler

**Ursache:** Backend versucht sich zu verbinden, bevor PostgreSQL bereit ist

**Lösung:** 
- Health Check wartet automatisch
- Falls Problem besteht: 30 Sekunden warten und neu versuchen

## Production Best Practices

1. **Starkes Passwort verwenden**
   ```bash
   # Zufälliges Passwort generieren
   openssl rand -base64 32
   ```

2. **Passwort nie in Git committen**
   - `.env` ist in `.gitignore`
   - Nur `.env.example` committen (ohne echte Passwörter)

3. **Separate User für Backend**
   ```sql
   CREATE USER app_user WITH PASSWORD 'sicheres_passwort';
   GRANT CONNECT ON DATABASE creativespace TO app_user;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
   ```

4. **Regelmäßige Backups**
   ```bash
   docker compose exec postgres pg_dump -U csuser creativespace > backup.sql
   ```

5. **PostgreSQL Tuning**
   - `shared_buffers` anpassen
   - `max_connections` limitieren
   - Connection Pooling nutzen (HikariCP bereits konfiguriert)
