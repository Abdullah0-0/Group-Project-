-- Run ONCE in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Supabase keeps extensions in the "extensions" schema (not "public"), which keeps the public schema clean.
-- Safe to run again.
create extension if not exists pg_trgm with schema extensions;   -- fuzzy text matching: similarity()
create extension if not exists vector  with schema extensions;   -- pgvector: embeddings, cosine distance <=>
