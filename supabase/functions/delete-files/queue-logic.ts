// Pure helpers for the delete-files Edge Function (no Deno or network calls, so they are unit-tested in Node:
// backend/tests/unit/queue-logic.test.js).

export const MAX_ATTEMPTS = 3;                 // same as the old BullMQ { attempts: 3 }
export const VISIBILITY_TIMEOUT_SECONDS = 120; // a message being processed is hidden from other consumers for this long
export const BATCH_SIZE = 10;                  // messages per run (each holds up to 100 paths); keeps a run well inside the time limit
export const ALLOWED_BUCKETS = ['item-photos', 'claim-evidence'];

/** Delay before a failed message is tried again: 5s, 10s, 20s ... (the old BullMQ { type: 'exponential', delay: 5000 }).
 *  readCount is pgmq's read_ct, which is 1 on the first attempt. */
export function backoffSeconds(readCount: number): number {
  return 5 * 2 ** Math.max(0, readCount - 1);
}

/** After this many attempts the message goes to the dead-letter queue instead of being retried. */
export function shouldDeadLetter(readCount: number): boolean {
  return readCount >= MAX_ATTEMPTS;
}

/** Compares secrets without leaking, through timing, how many leading characters were right. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type DeletionMessage = { bucket: string; paths: string[] };

// same shape as the keys Express creates: uploads/<userId>/<uuid>.<ext>
const KEY = /^uploads\/[\w-]+\/[\w-]+\.\w+$/;

/** Rejects anything that is not exactly what the SQL job writes, so a bad message can never delete the wrong thing. */
export function parseMessage(raw: unknown): DeletionMessage {
  if (!raw || typeof raw !== 'object') throw new Error('message is not an object');
  const { bucket, paths } = raw as Record<string, unknown>;
  if (typeof bucket !== 'string' || !ALLOWED_BUCKETS.includes(bucket)) throw new Error(`bucket not allowed: ${String(bucket)}`);
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > 1000) throw new Error('paths must be a list of 1 to 1000 items');
  for (const p of paths) if (typeof p !== 'string' || !KEY.test(p)) throw new Error(`invalid storage path: ${String(p).slice(0, 80)}`);
  return { bucket, paths: paths as string[] };
}
