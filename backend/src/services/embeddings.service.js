import { db } from '../lib/db.js';
import { enqueue } from '../jobs/queue.js';

/**
 * Embeddings are generated only by the Supabase Edge Function using Gemini.
 * The Express API never receives or stores the Gemini API key.
 */
export async function generateEmbedding(kind, id) {
  return enqueue(kind, id);
}

export async function backfillEmbeddings({ force = false } = {}) {
  const lost = force
    ? await db.$queryRaw`SELECT id FROM "LostItem" WHERE status = 'ACTIVE'`
    : await db.$queryRaw`SELECT id FROM "LostItem" WHERE status = 'ACTIVE' AND embedding IS NULL`;
  const found = force
    ? await db.$queryRaw`SELECT id FROM "FoundItem" WHERE status = 'ACTIVE'`
    : await db.$queryRaw`SELECT id FROM "FoundItem" WHERE status = 'ACTIVE' AND embedding IS NULL`;
  let queued = 0;
  for (const row of lost) if (await enqueue('lost', row.id)) queued++;
  for (const row of found) if (await enqueue('found', row.id)) queued++;
  return { pending: lost.length + found.length, queued };
}
