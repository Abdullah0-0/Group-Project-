-- Link application profiles to the authoritative Supabase Auth user UUID.
ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS auth_user_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_auth_user_id_key"
  ON public."User"(auth_user_id);
