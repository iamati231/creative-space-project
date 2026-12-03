-- Audit-Log um Autor, alter Wert und neuer Wert erweitern
ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS performed_by VARCHAR(255),
    ADD COLUMN IF NOT EXISTS old_value    TEXT,
    ADD COLUMN IF NOT EXISTS new_value    TEXT;
