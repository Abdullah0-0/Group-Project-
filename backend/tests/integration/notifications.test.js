import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { buildApp, makeApp, seedBase, db } from '../helpers/app.js';
import { notify, registerSSE, connectionCount, MAX_CONNECTIONS } from '../../src/services/notifications.service.js';

let base;
beforeEach(async () => {
  base = await seedBase();
});
const mk = async (user, n, over = {}) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(
      await db.notification.create({
        data: {
          user_id: user.id,
          type: 'T',
          title: `n${i}`,
          body: 'b',
          ...over,
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 3));
  }
  return out;
};

describe('notifications REST', () => {
  it('lists newest first with cursor paging, unread count and unread filter', async () => {
    const req = makeApp();
    const as = (r) => r.set('x-test-user', base.student.id);
    await mk(base.student, 5);
    await mk(base.student2, 2);
    const p1 = (await as(req.get('/api/v1/notifications?limit=2'))).body;
    expect(p1.items.map((n) => n.title)).toEqual(['n4', 'n3']);
    expect(p1.unread).toBe(5);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = (await as(req.get(`/api/v1/notifications?limit=2&cursor=${p1.nextCursor}`))).body;
    expect(p2.items.map((n) => n.title)).toEqual(['n2', 'n1']);
    const p3 = (await as(req.get(`/api/v1/notifications?limit=2&cursor=${p2.nextCursor}`))).body;
    expect(p3.items.map((n) => n.title)).toEqual(['n0']);
    expect(p3.nextCursor).toBeNull();
    expect(JSON.stringify(p1)).not.toContain('user_id'); // other users' data never appears
    await as(req.patch(`/api/v1/notifications/${p1.items[0].id}`).send({ is_read: true }));
    expect((await as(req.get('/api/v1/notifications?unread=true'))).body).toMatchObject({ unread: 4 });
    expect((await as(req.get('/api/v1/notifications?unread=true'))).body.items).toHaveLength(4);
  });
  it('mark-one is owner-only and validated; mark-all-read clears the badge', async () => {
    const req = makeApp();
    const [n] = await mk(base.student, 2);
    const patch = (u, body) => req.patch(`/api/v1/notifications/${n.id}`).set('x-test-user', u.id).send(body);
    expect((await patch(base.student2, { is_read: true })).status).toBe(404);
    expect((await patch(base.student, { is_read: false })).status).toBe(400);
    expect((await patch(base.student, { is_read: true })).status).toBe(200);
    expect(db._t.notification.find((x) => x.id === n.id).read_at).toBeInstanceOf(Date);
    expect((await req.post('/api/v1/notifications/read-all').set('x-test-user', base.student.id)).status).toBe(200);
    expect((await req.get('/api/v1/notifications').set('x-test-user', base.student.id)).body.unread).toBe(0);
  });
});

describe('Server-Sent Events', () => {
  let server;
  afterEach(() => new Promise((r) => (server ? server.close(r) : r())));

  const open = (userId, headers = {}) =>
    new Promise((resolve) => {
      server = buildApp().listen(0, () => {
        const out = { chunks: '', status: null, type: null };
        const r = http.get(
          {
            port: server.address().port,
            path: '/api/v1/notifications/stream',
            headers: { 'x-test-user': userId, ...headers },
          },
          (res) => {
            out.status = res.statusCode;
            out.type = res.headers['content-type'];
            res.setEncoding('utf8');
            res.on('data', (c) => (out.chunks += c));
            resolve({ out, close: () => r.destroy() });
          },
        );
      });
    });
  const until = async (fn, ms = 2000) => {
    const t = Date.now();
    while (!fn()) {
      if (Date.now() - t > ms) throw new Error('timed out waiting for SSE data: ' + JSON.stringify(fn.toString()));
      await new Promise((r) => setTimeout(r, 10));
    }
  };

  it('streams live notifications as unnamed events with ids (so EventSource.onmessage fires)', async () => {
    const { out, close } = await open(base.student.id);
    expect(out.status).toBe(200);
    expect(out.type).toMatch(/text\/event-stream/);
    await until(() => out.chunks.includes('retry: 3000'));
    const n = await notify(base.student.id, {
      type: 'MATCH_FOUND',
      title: 'New match found',
      body: 'x',
      link: '/recommendations',
    });
    await until(() => out.chunks.includes('"New match found"'));
    expect(out.chunks).toContain(`id: ${n.id}`);
    expect(out.chunks).not.toMatch(/^event:/m); // a named event would never reach onmessage
    const payload = JSON.parse(
      out.chunks
        .split('\n')
        .find((l) => l.startsWith('data: '))
        .slice(6),
    );
    expect(payload).toMatchObject({
      title: 'New match found',
      link: '/recommendations',
      is_read: false,
    });
    expect(payload.user_id).toBeUndefined();
    expect(db._t.notification).toHaveLength(1); // write-then-push: persisted too
    close();
  });
  it('other users never receive it', async () => {
    const a = await open(base.student.id);
    await until(() => a.out.chunks.includes('retry'));
    await notify(base.student2.id, {
      type: 'T',
      title: 'private to student2',
      body: 'b',
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(a.out.chunks).not.toContain('private to student2');
    a.close();
  });
  it('on reconnect with Last-Event-ID, replays only what was missed', async () => {
    const [first, second, third] = await mk(base.student, 3);
    const { out, close } = await open(base.student.id, {
      'last-event-id': first.id,
    });
    await until(() => out.chunks.includes('"n2"'));
    expect(out.chunks).toContain(`id: ${second.id}`);
    expect(out.chunks).toContain(`id: ${third.id}`);
    expect(out.chunks).not.toContain(`id: ${first.id}`);
    close();
  });
  it('requires sign-in', async () => {
    const { out, close } = await open('nobody');
    expect(out.status).toBe(401);
    close();
  });
  it(`keeps at most ${MAX_CONNECTIONS} connections per user, dropping the oldest`, () => {
    const mkRes = () => ({
      ended: false,
      end() {
        this.ended = true;
      },
      write() {},
    });
    const rs = Array.from({ length: MAX_CONNECTIONS + 2 }, mkRes);
    const un = rs.map((r) => registerSSE('u-limit', r));
    expect(connectionCount('u-limit')).toBe(MAX_CONNECTIONS);
    expect(rs.slice(0, 2).every((r) => r.ended)).toBe(true);
    expect(rs.slice(2).every((r) => !r.ended)).toBe(true);
    un.forEach((u) => u());
    expect(connectionCount('u-limit')).toBe(0);
  });
});
