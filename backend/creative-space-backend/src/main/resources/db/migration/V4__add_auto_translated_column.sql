-- V4: Add is_auto_translated column to translations table

ALTER TABLE translations
ADD COLUMN is_auto_translated BOOLEAN DEFAULT FALSE;

-- Update description
COMMENT ON COLUMN translations.is_auto_translated IS 'Indicates if translation was automatically generated via DeepL API';
