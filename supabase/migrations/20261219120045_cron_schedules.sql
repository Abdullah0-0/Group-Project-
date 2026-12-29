-- Scheduling (Supabase Cron = pg_cron). Cron only STARTS work; the queue (pgmq) holds it; the SQL functions and the
-- Edge Function actually DO it. These three replace node-cron + BullMQ.
-- All times are UTC. cron.schedule with an existing name replaces that job, so this file is safe to run again.

-- the shared secret (created by migration "vault_cron_secret")
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cron_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'cron_secret', 'Shared secret: pg_cron to Edge Functions');
  end if;
end $$;

-- every 30 minutes: 7-day custody deadline check (pure SQL, no Edge Function needed)
select cron.schedule('custody-check', '*/30 * * * *', $$select public.run_custody_check()$$);

-- nightly 02:15 UTC: anonymise expired data, queue the files for deletion
select cron.schedule('retention-nightly', '15 2 * * *', $$select public.run_retention()$$);

-- every minute: the Edge Function drains the file-deletion queue (does nothing when the queue is empty)
select cron.schedule('process-file-deletions', '* * * * *', $$
  select net.http_post(
    url := 'https://uueazevpzjehrlrecuvd.supabase.co/functions/v1/delete-files',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$$);
