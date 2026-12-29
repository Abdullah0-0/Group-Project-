import { db } from '../lib/db.js';

/** Enqueue a matching job in Supabase Queues (pgmq). The Edge Function consumes it. */
export async function enqueue(kind, id) {
  if (!['lost', 'found'].includes(kind) || !id) throw new Error('Invalid item matching job');
  try {
    await db.$queryRaw`SELECT public.enqueue_item_matching(${kind}, ${id})`;
    return true;
  } catch (error) {
    console.error(`[queue] could not enqueue ${kind} item:`, error.message);
    return false;
  }
}
export const enqueueLostItem = (id) => enqueue('lost', id);
export const enqueueFoundItem = (id) => enqueue('found', id);
