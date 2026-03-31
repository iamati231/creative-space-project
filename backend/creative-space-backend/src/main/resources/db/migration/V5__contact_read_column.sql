-- V5: Contacts-Tabelle erweitern (gelesen-Status)
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS read BOOLEAN NOT NULL DEFAULT FALSE;
