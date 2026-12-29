// Edge Function: consumes the "file_deletions" queue (pgmq) and deletes the files through the Storage API.
// Why a function: SQL cannot delete the stored files (deleting rows from storage.objects leaves them behind).
// Who starts it: pg_cron, every minute, with a shared secret in the x-cron-secret header (see migration 0600).
// Pattern: read -> process -> delete message. A crash leaves the message in the queue; it becomes visible again after
// the visibility timeout and is retried. After MAX_ATTEMPTS it moves to "file_deletions_dlq" and is logged as JOB_FAILED.
import postgres from 'npm:postgres@3.4.4';
import { createClient } from 'npm:@supabase/supabase-js@2.49.1';
import { BATCH_SIZE, VISIBILITY_TIMEOUT_SECONDS, backoffSeconds, constantTimeEqual, parseMessage, shouldDeadLetter } from './queue-logic.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 1, prepare: false, idle_timeout: 5 });
  try {
    // 1. Authenticate the caller against the secret stored in Supabase Vault.
    const [row] = await sql`select decrypted_secret as secret from vault.decrypted_secrets where name = 'cron_secret'`;
    if (!row) return json({ error: 'cron_secret is not configured' }, 500);
    if (!constantTimeEqual(req.headers.get('x-cron-secret') ?? '', row.secret)) return json({ error: 'unauthorized' }, 401);

    const storage = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }).storage;

    // 2. Take a batch. While we hold a message nobody else gets it (visibility timeout).
    const messages = await sql`select msg_id, read_ct, message from pgmq.read('file_deletions', ${VISIBILITY_TIMEOUT_SECONDS}::int, ${BATCH_SIZE}::int)`;
    let deleted = 0, files = 0, retried = 0, deadLettered = 0;

    for (const m of messages) {
      try {
        const { bucket, paths } = parseMessage(m.message);
        const { error } = await storage.from(bucket).remove(paths);   // removing a file that is already gone is not an error
        if (error) throw new Error(error.message);
        await sql`select pgmq.delete('file_deletions', ${m.msg_id}::bigint)`;
        deleted++; files += paths.length;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        if (shouldDeadLetter(Number(m.read_ct))) {
          await sql`select pgmq.send('file_deletions_dlq', ${sql.json(m.message)}::jsonb)`;
          await sql`select pgmq.delete('file_deletions', ${m.msg_id}::bigint)`;
          await sql`insert into "AuditLog"(action, entity_type, entity_id, new_value)
                    values ('JOB_FAILED', 'Job', 'FILE_DELETION', ${sql.json({ error: reason, msg_id: String(m.msg_id), attempts: Number(m.read_ct) })})`;
          deadLettered++;
        } else {
          await sql`select pgmq.set_vt('file_deletions', ${m.msg_id}::bigint, ${backoffSeconds(Number(m.read_ct))}::int)`;
          retried++;
        }
      }
    }

    if (messages.length > 0) {
      await sql`insert into "AuditLog"(action, entity_type, entity_id, new_value)
                values ('JOB_RUN', 'Job', 'FILE_DELETION', ${sql.json({ messages: messages.length, deleted, files, retried, deadLettered })})`;
    }
    return json({ messages: messages.length, deleted, files, retried, deadLettered });
  } catch (err) {
    console.error('delete-files failed:', err);
    return json({ error: 'internal error' }, 500);
  } finally {
    await sql.end({ timeout: 5 });
  }
});
