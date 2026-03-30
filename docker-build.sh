#!/bin/bash

# ========================================================================
# Creative Space - Docker Build & Start Script
# ========================================================================

set -e  # Exit on error

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}"
echo "=========================================="
echo "  Creative Space - Docker Setup"
echo "=========================================="
echo -e "${NC}"

# Check if we're in the right directory
if [ ! -f "docker-compose.yml" ]; then
    echo -e "${RED}❌ Fehler: docker-compose.yml nicht gefunden!${NC}"
    echo "Bitte führen Sie dieses Script im /app Verzeichnis aus:"
    echo "  cd /app && ./docker-build.sh"
    exit 1
fi

# Check if .env exists
if [ ! -f ".env" ]; then
    echo -e "${YELLOW}⚠️  .env nicht gefunden. Erstelle aus .env.example...${NC}"
    if [ -f ".env.example" ]; then
        cp .env.example .env
        echo -e "${GREEN}✅ .env erstellt. Bitte anpassen falls nötig.${NC}"
    else
        echo -e "${RED}❌ .env.example nicht gefunden!${NC}"
        exit 1
    fi
fi

# Check required files
echo -e "${BLUE}🔍 Prüfe erforderliche Dateien...${NC}"

if [ ! -f "frontend/package.json" ]; then
    echo -e "${RED}❌ frontend/package.json nicht gefunden!${NC}"
    exit 1
fi

if [ ! -f "frontend/yarn.lock" ]; then
    echo -e "${YELLOW}⚠️  frontend/yarn.lock nicht gefunden. Wird generiert...${NC}"
    cd frontend && yarn install && cd ..
fi

if [ ! -f "backend/creative-space-backend/pom.xml" ]; then
    echo -e "${RED}❌ backend/creative-space-backend/pom.xml nicht gefunden!${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Alle erforderlichen Dateien vorhanden${NC}"

# Ask user for action
echo ""
echo "Was möchten Sie tun?"
echo "  1) Services neu bauen und starten (empfohlen)"
echo "  2) Services starten (ohne neu zu bauen)"
echo "  3) Services stoppen"
echo "  4) Services stoppen und Volumes löschen (Datenbank zurücksetzen)"
echo "  5) Logs anzeigen"
echo "  6) Status anzeigen"
echo ""
read -p "Auswahl (1-6): " choice

case $choice in
    1)
        echo -e "${BLUE}🔨 Baue und starte Services...${NC}"
        docker-compose down
        docker-compose up -d --build
        echo -e "${GREEN}✅ Services gestartet!${NC}"
        echo ""
        echo "Services verfügbar unter:"
        echo "  🌐 Frontend:    http://localhost:3000"
        echo "  🔧 Backend API: http://localhost:8081/api"
        echo "  📧 Mailpit:     http://localhost:8025"
        echo "  🗄️  PostgreSQL:  localhost:5432"
        echo ""
        echo "Logs anzeigen: docker-compose logs -f"
        ;;
    2)
        echo -e "${BLUE}▶️  Starte Services...${NC}"
        docker-compose up -d
        echo -e "${GREEN}✅ Services gestartet!${NC}"
        ;;
    3)
        echo -e "${YELLOW}⏹️  Stoppe Services...${NC}"
        docker-compose down
        echo -e "${GREEN}✅ Services gestoppt${NC}"
        ;;
    4)
        echo -e "${RED}⚠️  ACHTUNG: Alle Daten werden gelöscht!${NC}"
        read -p "Fortfahren? (ja/nein): " confirm
        if [ "$confirm" = "ja" ]; then
            docker-compose down -v
            echo -e "${GREEN}✅ Services gestoppt und Volumes gelöscht${NC}"
        else
            echo "Abgebrochen."
        fi
        ;;
    5)
        echo -e "${BLUE}📋 Zeige Logs...${NC}"
        docker-compose logs -f
        ;;
    6)
        echo -e "${BLUE}📊 Service Status:${NC}"
        docker-compose ps
        ;;
    *)
        echo -e "${RED}❌ Ungültige Auswahl${NC}"
        exit 1
        ;;
esac
