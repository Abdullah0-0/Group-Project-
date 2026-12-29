-- Extensions used by the app. Safe to run again.
create extension if not exists pg_trgm with schema extensions;   -- fuzzy text matching: similarity()
create extension if not exists vector  with schema extensions;   -- pgvector: 384-dimension embeddings, cosine distance <=>
create extension if not exists pgmq;                             -- Supabase Queues (creates the "pgmq" schema)
create extension if not exists pg_net  with schema extensions;   -- lets SQL call Edge Functions over HTTP (functions live in the "net" schema)
create extension if not exists pg_cron with schema pg_catalog;   -- scheduler (functions live in the "cron" schema)
