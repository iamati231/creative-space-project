-- V7: Contacts-Tabelle erweitern (E-Mail-Benachrichtigung fehlgeschlagen-Status)
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS notification_failed BOOLEAN NOT NULL DEFAULT FALSE;
