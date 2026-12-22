-- Tracks the last published slug before it was changed, so GET /{old-slug} can redirect 301 to the new one.
ALTER TABLE pages ADD COLUMN previous_slug TEXT;
