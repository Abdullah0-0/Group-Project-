import { db } from '../lib/db.js';
import { registerSSE, writeEvent } from '../services/notifications.service.js';
import { serializeNotification } from '../utils/serializers.js';

export async function stream(req, res) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  const unregister = registerSSE(req.user.id, res);
  const beat = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(beat);
    unregister();
  });

  // Reconnect with Last-Event-ID: replay anything created after that notification.
  const last = req.get('last-event-id');
  if (last) {
    const anchor = await db.notification.findFirst({
      where: { id: last, user_id: req.user.id },
    });
    if (anchor) {
      const missed = await db.notification.findMany({
        where: { user_id: req.user.id, created_at: { gt: anchor.created_at } },
        orderBy: { created_at: 'asc' },
        take: 50,
      });
      missed.forEach((n) => writeEvent(res, n));
    }
  }
}

export async function list(req, res) {
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const where = {
    user_id: req.user.id,
    ...(req.query.unread === 'true' && { is_read: false }),
  };
  const rows = await db.notification.findMany({
    where,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(req.query.cursor && {
      cursor: { id: String(req.query.cursor) },
      skip: 1,
    }),
  });
  const page = rows.slice(0, limit);
  const unread = await db.notification.count({
    where: { user_id: req.user.id, is_read: false },
  });
  res.json({
    items: page.map(serializeNotification),
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    unread,
  });
}

export async function markRead(req, res) {
  const r = await db.notification.updateMany({
    where: { id: req.params.id, user_id: req.user.id },
    data: { is_read: true, read_at: new Date() },
  });
  if (!r.count) return res.status(404).json({ message: 'Notification not found' });
  res.json({ ok: true });
}
export async function markAllRead(req, res) {
  await db.notification.updateMany({
    where: { user_id: req.user.id, is_read: false },
    data: { is_read: true, read_at: new Date() },
  });
  res.json({ ok: true });
}
