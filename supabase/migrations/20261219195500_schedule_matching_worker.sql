-- Apply only after adding GEMINI_API_KEY under Supabase Edge Functions -> Secrets.
select cron.schedule(
  'process-item-matching',
  '* * * * *',
  $job$
    select net.http_post(
      url := 'https://uueazevpzjehrlrecuvd.supabase.co/functions/v1/matching-worker',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    )
  $job$
);
