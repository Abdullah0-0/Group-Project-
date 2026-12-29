# Supabase migration status

Project: **CampusLostAndFound** · ref `uueazevpzjehrlrecuvd` · Tokyo region · PostgreSQL 17

## Live Supabase components

| Component | Live status |
|---|---|
| Application tables and relationships | Present |
| RLS enabled on exposed application tables | Yes; direct client table access is intentionally denied |
| `pg_trgm`, `vector`, `pgmq`, `pg_cron`, `pg_net`, Vault | Installed |
| Private `item-photos` and `claim-evidence` buckets | Present |
| `file_deletions` and dead-letter queues | Present |
| `item_matching` and dead-letter queues | Present |
| Custody and nightly retention cron jobs | Present |
| `delete-files` Edge Function | Active |
| `matching-worker` Edge Function | Deployed and active |
| Gemini vector columns | `vector(768)` on both item tables |
| `before_user_created_uop` Auth hook function | Created; enable it in Authentication → Hooks |
| `recalculate_item_matches` database function | Created |
| Notification insert trigger (`pg_notify`) | Active; Express listens over `DIRECT_URL` and pushes SSE to connected browsers |
| Matching worker cron schedule | Pending Gemini API secret; apply `20261219195500_schedule_matching_worker.sql` after adding the secret |

The database tables are intentionally locked behind the Express API. The backend uses the Supabase service credential for private Storage operations and verifies each user's Supabase Auth access token before protected API operations. The backend's dedicated PostgreSQL session-pooler connection listens on `new_notification`, so notifications inserted by the Express API, Edge Functions or `pg_cron` reach active SSE clients.

## Secrets that must be configured by the project owner

1. **Backend `.env`:** Supabase URL, publishable key, service-role/secret key, database pooler URLs and `ENCRYPTION_KEY`.
2. **Supabase Edge Function secret:** `GEMINI_API_KEY`.
3. **Google OAuth provider:** Client ID and Client Secret in Authentication → Providers → Google.
4. **Auth hook:** enable the Postgres function `public.before_user_created_uop` as the Before User Created hook.
5. **Frontend `.env`:** Supabase URL and publishable key only.

Do not share these secrets in chat or commit them.

## Background jobs

- `custody-check` runs every 30 minutes.
- `retention-nightly` runs at 02:15 UTC.
- `process-file-deletions` runs every minute.
- `process-item-matching` will run every minute after the Gemini secret is configured and its schedule migration is applied.

The matching queue is filled by Express through `public.enqueue_item_matching(kind, id)`. The Edge Function generates Gemini embeddings and invokes `public.recalculate_item_matches`.

## Useful checks

```sql
select jobname, schedule, active from cron.job order by jobname;
select * from pgmq.list_queues() order by queue_name;
select * from public."AuditLog" where action in ('JOB_RUN','JOB_FAILED') order by created_at desc limit 30;
```

After adding `GEMINI_API_KEY`, apply the matching schedule SQL file, then create a test lost item and found item and confirm that their vectors and recommendations are populated.
