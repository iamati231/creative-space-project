-- V7: Optimistic-Locking für Settings (verhindert verlorene Updates bei gleichzeitigen Edits)
ALTER TABLE settings ADD COLUMN IF NOT EXISTS version BIGINT DEFAULT 0;
