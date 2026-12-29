-- Remove the @uop.edu.pk domain restriction from the Auth hook so any valid email
-- (including regular Gmail accounts and email/password signups) can create an account.
-- Keeping the function signature as a no-op prevents signup failures if the
-- Before User Created hook is still enabled in the Supabase Dashboard.
CREATE OR REPLACE FUNCTION public.before_user_created_uop(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RETURN '{}'::jsonb;
END;
$$;

GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.before_user_created_uop(jsonb) TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.before_user_created_uop(jsonb) FROM anon, authenticated, public;
