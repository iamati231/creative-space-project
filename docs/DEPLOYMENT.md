# Deployment Environment Variables

Dieser Leitfaden beschreibt alle erforderlichen Environment Variables für das Deployment.

## 🔐 Erforderliche Variables

### **1. Datenbank (PostgreSQL)**

```bash
DB_URL=jdbc:postgresql://your-db-host:5432/your-database
DB_USER=your-db-user
DB_PASSWORD=your-db-password
```

**Hinweis:** Wenn Sie auf Emergent deployen, müssen Sie einen **externen PostgreSQL-Service** verwenden, da Emergent nur MongoDB unterstützt.

Empfohlene Services:
- [Railway](https://railway.app/) - Einfach, automatische Backups
- [Supabase](https://supabase.com/) - PostgreSQL mit zusätzlichen Features
- [AWS RDS](https://aws.amazon.com/rds/) - Enterprise-Option
- [Neon](https://neon.tech/) - Serverless PostgreSQL

### **2. JWT Secret**

```bash
JWT_SECRET=your-super-secure-random-secret-here-min-32-chars
```

**Generieren Sie ein sicheres Secret:**
```bash
openssl rand -base64 32
```

### **3. Admin-Credentials**

```bash
ADMIN_USERNAME=admin
ADMIN_EMAIL=admin@yourdomain.com
ADMIN_PASSWORD=SecurePassword123!
```

### **4. CORS Origins**

```bash
CORS_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
```

**Development:** `*` (alle Origins erlaubt)  
**Production:** Spezifische Domains angeben

### **5. Mail-Konfiguration (Optional)**

```bash
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=your-email@gmail.com
MAIL_PASSWORD=your-app-password
MAIL_TO=contact@yourdomain.com
MAIL_SENDER=noreply@yourdomain.com
MAIL_TIME_ZONE=Europe/Berlin   # Zeitzone der Uhrzeiten in den Mails (Standard: Europe/Berlin)
```

### **6. File Upload (Optional)**

```bash
UPLOAD_DIR=/app/uploads
MAX_FILE_SIZE=10485760
```

---

## 📋 Deployment Checkliste

### **Vor dem Deployment:**

- [ ] PostgreSQL-Datenbank eingerichtet (extern)
- [ ] Alle erforderlichen Environment Variables gesetzt
- [ ] JWT_SECRET generiert (mindestens 32 Zeichen)
- [ ] Admin-Password geändert (nicht Standard-Passwort verwenden)
- [ ] CORS für Production-Domain konfiguriert
- [ ] Mail-Server konfiguriert (falls Kontaktformular verwendet)

### **Backend bauen:**

```bash
cd /app/backend/creative-space-backend
mvn clean package -DskipTests
```

### **Frontend bauen (Production):**

```bash
cd /app/frontend
yarn build
```

---

## 🐳 Docker Deployment

### **docker-compose.yml Beispiel:**

```yaml
version: '3.8'

services:
  backend:
    build: ./backend/creative-space-backend
    ports:
      - "8001:8001"
    environment:
      - SPRING_PROFILES_ACTIVE=prod
      - DB_URL=${DB_URL}
      - DB_USER=${DB_USER}
      - DB_PASSWORD=${DB_PASSWORD}
      - JWT_SECRET=${JWT_SECRET}
      - ADMIN_USERNAME=${ADMIN_USERNAME}
      - ADMIN_EMAIL=${ADMIN_EMAIL}
      - ADMIN_PASSWORD=${ADMIN_PASSWORD}
      - CORS_ORIGINS=${CORS_ORIGINS}
    volumes:
      - uploads:/app/uploads
    restart: unless-stopped

  frontend:
    build: ./frontend
    ports:
      - "80:80"
    environment:
      - REACT_APP_BACKEND_URL=/api
    depends_on:
      - backend
    restart: unless-stopped

volumes:
  uploads:
```

### **Deployment starten:**

```bash
docker compose up -d
```

---

## 🚀 Emergent Deployment

### **Wichtig:**

Emergent unterstützt **nur MongoDB**. Für PostgreSQL benötigen Sie:

1. **Externen PostgreSQL-Service** (Railway, Supabase, etc.)
2. **DB_URL, DB_USER, DB_PASSWORD** in Emergent Environment Variables setzen

### **Environment Variables in Emergent setzen:**

1. Projekt öffnen
2. Settings → Environment Variables
3. Alle erforderlichen Variables hinzufügen
4. Deployment starten

---

## 🔧 Troubleshooting

### **Backend startet nicht:**
- Prüfen Sie `DB_URL`, `DB_USER`, `DB_PASSWORD`
- Datenbank erreichbar?
- Flyway-Migrationen erfolgreich?

### **CORS-Fehler:**
- `CORS_ORIGINS` korrekt gesetzt?
- Production-Domain in der Liste?

### **Admin-Login funktioniert nicht:**
- `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` gesetzt?
- AdminSeeder gelaufen?

### **File-Upload funktioniert nicht:**
- `UPLOAD_DIR` Verzeichnis existiert?
- Schreibrechte vorhanden?

---

## 📚 Weitere Dokumentation

- [Spring Boot Environment Variables](https://docs.spring.io/spring-boot/docs/current/reference/html/features.html#features.external-config)
- [PostgreSQL Connection Strings](https://www.postgresql.org/docs/current/libpq-connect.html#LIBPQ-CONNSTRING)
- [Docker Compose Reference](https://docs.docker.com/compose/compose-file/)
