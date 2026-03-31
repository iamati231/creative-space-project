# Docker Build Fehler - Analyse & Lösung

## 🔴 Probleme aus den Logs:

### 1. Frontend Build Fehler
```
ERROR: failed to calculate checksum of ref: "/yarn.lock": not found
```

**Ursache:** Docker Build Context findet `yarn.lock` nicht

**Lösung:**
- ✅ Datei existiert in `/app/frontend/yarn.lock`
- ✅ .dockerignore ignoriert yarn.lock NICHT
- ✅ Dockerfile Syntax korrekt
- Problem: Docker Compose Context muss vom ROOT aus aufgerufen werden

### 2. Backend Build Fehler
```
ERROR: docker.io/library/eclipse-temurin:25-jdk: not found
```

**Ursache:** Java 25 Images existieren noch nicht

**Lösung:**
- ✅ **BEHOBEN**: Dockerfile auf Java 21 aktualisiert
- Java 25 ist noch in Early Access, nicht für Produktion
- Java 21 ist LTS (Long Term Support)

## ✅ Behobene Änderungen:

### Backend Dockerfile
```dockerfile
# VORHER: eclipse-temurin:25-jdk
# NACHHER: eclipse-temurin:21-jdk
FROM eclipse-temurin:21-jdk AS build
...
FROM eclipse-temurin:21-jre
```

## 🚀 Korrekte Ausführung:

### Von /app aus ausführen:
```bash
# Terminal im /app Verzeichnis öffnen
cd /app

# Docker Compose ausführen
docker compose up -d --build
```

### NICHT von /app/frontend oder /app/backend aus:
```bash
# ❌ FALSCH - Context fehlt
cd /app/frontend
docker compose up

# ❌ FALSCH - docker-compose.yml nicht gefunden
cd /app/backend
docker compose up
```

## 📋 Schritt-für-Schritt Anleitung:

### 1. Vorbereitung
```bash
# Ins Root-Verzeichnis wechseln
cd /app

# Environment prüfen
cat .env

# Dateien prüfen
ls -la frontend/ | grep -E "package.json|yarn.lock|Dockerfile"
ls -la backend/creative-space-backend/ | grep -E "pom.xml|Dockerfile"
```

### 2. Alte Container/Images entfernen (Optional)
```bash
# Alte Container stoppen und entfernen
docker compose down

# Alte Images entfernen (falls vorhanden)
docker images | grep creative-space
docker rmi creative-space-project-frontend creative-space-project-backend
```

### 3. Neu bauen und starten
```bash
# Von /app aus:
docker compose up -d --build

# Logs verfolgen
docker compose logs -f
```

### 4. Services prüfen
```bash
# Status
docker compose ps

# Einzelne Logs
docker compose logs backend
docker compose logs frontend
docker compose logs postgres
```

## 🔍 Troubleshooting:

### Falls yarn.lock immer noch nicht gefunden wird:

**Option 1: package-lock.json verwenden (npm statt yarn)**
```dockerfile
# In frontend/Dockerfile ändern:
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps
```

**Option 2: yarn.lock neu generieren**
```bash
cd /app/frontend
rm -f yarn.lock package-lock.json
yarn install
```

**Option 3: Build Context explizit setzen**
```yaml
# In docker-compose.yml:
frontend:
  build:
    context: .
    dockerfile: ./frontend/Dockerfile
```

## 📝 Wichtige Hinweise:

### Java Version:
- ✅ Java 21 LTS (empfohlen für Produktion)
- ❌ Java 25 (Early Access, nicht verfügbar)
- Alternative: Java 17 LTS auch möglich

### Node/Yarn Version:
- Image: `node:20-alpine`
- Yarn: Wird automatisch installiert
- Package Manager: Yarn (nicht npm)

### Build Kontext:
- **Wichtig:** Immer von `/app` aus bauen
- Context Pfade relativ zu docker-compose.yml
- .dockerignore beachtet

## 🎯 Nächste Schritte:

1. **Ins /app Verzeichnis wechseln**
2. **docker compose up -d --build ausführen**
3. **Logs prüfen**
4. **Bei Erfolg: http://localhost:3000 öffnen**

## 🐛 Falls weitere Fehler auftreten:

1. **Speicherplatz prüfen:**
   ```bash
   df -h
   docker system df
   ```

2. **Docker Logs prüfen:**
   ```bash
   docker compose logs --tail=100
   ```

3. **Container Status:**
   ```bash
   docker compose ps
   docker compose logs backend | tail -50
   ```

4. **Netzwerk prüfen:**
   ```bash
   docker network ls
   docker network inspect creative-space-network
   ```
