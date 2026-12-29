-- Locks the "public" schema so that Supabase's automatic Data API (PostgREST) cannot read or write our tables.
--
-- Why: Supabase publishes every table in "public" over HTTP to anyone holding the project's public (anon) key.
-- Prisma-created tables have Row Level Security OFF, so without this script they would be readable and writable
-- by the world, including encrypted private details, claim answers and the audit log.
--
-- What it does (deny by default; we define no policies on purpose):
--   1. Turns ON row level security for every table in public (existing ones now; see the note about new ones below).
--   2. Removes all table / sequence / function privileges of the API roles "anon" and "authenticated".
--   3. Makes tables, sequences and functions created LATER by this role private to the API roles as well.
-- The Express backend is unaffected: it connects as the database owner, which bypasses RLS.
-- "service_role" (used only server-side by Express / Edge Functions) keeps its privileges.
--
-- Idempotent: safe to run after every migration. Apply with:  npm run db:rls   (or via npm run db:harden)

do $$
declare r record;
begin
  for r in select schemaname, tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I.%I enable row level security', r.schemaname, r.tablename);
  end loop;
end $$;

do $$
declare api_role text;
begin
  foreach api_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = api_role) then
      execute format('revoke all on all tables    in schema public from %I', api_role);
      execute format('revoke all on all sequences in schema public from %I', api_role);
      execute format('revoke all on all functions in schema public from %I', api_role);
      execute format('alter default privileges for role %I in schema public revoke all on tables    from %I', current_user, api_role);
      execute format('alter default privileges for role %I in schema public revoke all on sequences from %I', current_user, api_role);
      execute format('alter default privileges for role %I in schema public revoke all on functions from %I', current_user, api_role);
    end if;
  end loop;
end $$;

-- By default every function is executable by PUBLIC, which includes anon, so it could be called over /rpc.
revoke all on all functions in schema public from public;
do $$ begin
  execute format('alter default privileges for role %I in schema public revoke all on functions from public', current_user);
end $$;

-- NOTE: a table created later (e.g. by a future migration) starts with RLS OFF. Run this script again after each
-- migration; CI and `npm run db:deploy` followed by `npm run db:harden` do exactly that.
