-- Supabase Auth is now the identity provider. Legacy Google OAuth IDs are retained
-- for historical rows but are no longer required for new user profiles.
ALTER TABLE public."User" ALTER COLUMN google_id DROP NOT NULL;
