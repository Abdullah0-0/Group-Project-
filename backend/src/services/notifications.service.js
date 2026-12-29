import { db } from '../lib/db.js';
import pg from 'pg';
import { serializeNotification } from '../utils/serializers.js';

// userId -> array of open SSE responses (spec: in-memory Map keyed by userId, max 5 per user, drop oldest)
const connections = new Map();
export const MAX_CONNECTIONS = 5;
let notificationListener;

export function registerSSE(userId, res) {
  const list = connections.get(userId) || [];
  while (list.length >= MAX_CONNECTIONS) {
    try {
      list.shift().end();
    } catch {
      /* already closed */
    }
  }
  list.push(res);
  connections.set(userId, list);
  return () => {
    const cur = connections.get(userId) || [];
    const i = cur.indexOf(res);
    if (i >= 0) cur.splice(i, 1);
    cur.length ? connections.set(userId, cur) : connections.delete(userId);
  };
}
export const connectionCount = (userId) => (connections.get(userId) || []).length;

/** Unnamed SSE events so the browser's EventSource.onmessage fires; id enables Last-Event-ID replay. */
export function writeEvent(res, n) {
  res.write(`id: ${n.id}\ndata: ${JSON.stringify(serializeNotification(n))}\n\n`);
}
function push(userId, n) {
  for (const res of connections.get(userId) || []) {
    try {
      writeEvent(res, n);
    } catch {
      /* connection gone */
    }
  }
}

/** Write-then-push: persist first so a crash can only cause a duplicate, never a lost notification. */
export async function notify(userId, { type, title, body, link = null }) {
  const n = await db.notification.create({
    data: { user_id: userId, type, title, body, link },
  });
  // Unit/integration tests do not start a PostgreSQL LISTEN connection.
  // Production pushes the INSERT through the database notification trigger below.
  if (process.env.NODE_ENV === 'test') push(userId, n);
  return n;
}

/**
 * One dedicated session-pooler connection listens for PostgreSQL NOTIFY events.
 * This also delivers notifications inserted by Edge Functions and pg_cron jobs,
 * not just notifications created inside the Express process.
 */
export async function startNotificationListener() {
  if (notificationListener) return async () => notificationListener?.end();
  const connectionString = process.env.DIRECT_URL;
  if (!connectionString) throw new Error('DIRECT_URL is required for PostgreSQL LISTEN/NOTIFY');
  const client = new pg.Client({ connectionString });
  client.on('notification', async (event) => {
    if (event.channel !== 'new_notification' || !event.payload) return;
    try {
      const { id, user_id: userId } = JSON.parse(event.payload);
      if (!id || !userId || !connections.has(userId)) return;
      const notification = await db.notification.findUnique({ where: { id } });
      if (notification) push(userId, notification);
    } catch (error) {
      console.error('[notifications] could not deliver database event:', error.message);
    }
  });
  client.on('error', (error) => {
    console.error('[notifications] PostgreSQL LISTEN connection error:', error.message);
  });
  await client.connect();
  await client.query('LISTEN new_notification');
  notificationListener = client;
  console.log('[notifications] listening for database notification events');
  return async () => {
    if (notificationListener === client) notificationListener = undefined;
    await client.end().catch((error) => console.error('[notifications] listener shutdown failed:', error.message));
  };
}
export const notifyMany = (userIds, payload) => Promise.all([...new Set(userIds)].map((id) => notify(id, payload)));
export async function adminIds() {
  return (
    await db.user.findMany({
      where: { roles: { has: 'ADMIN' }, is_active: true },
      select: { id: true },
    })
  ).map((u) => u.id);
}
export async function notifyAdmins(payload) {
  return notifyMany(await adminIds(), payload);
}
