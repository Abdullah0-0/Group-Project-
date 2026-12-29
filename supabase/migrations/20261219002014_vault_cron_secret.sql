-- Shared secret used by pg_cron to authenticate calls to private Edge Functions.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'cron_secret') THEN
    PERFORM vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'cron_secret',
      'Shared secret: pg_cron to Edge Functions'
    );
  END IF;
END $$;
