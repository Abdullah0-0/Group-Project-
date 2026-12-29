import { describe, it, expect, beforeEach } from 'vitest';
import { makeApp, seedBase, makeFound, db, DAY } from '../helpers/app.js';
import { encrypt } from '../../src/utils/crypto.js';

let req, base;
beforeEach(async () => {
  req = makeApp();
  base = await seedBase();
});
const as = (r, u) => r.set('x-test-user', u.id);
const lost = (u, over = {}) =>
  db.lostItem.create({
    data: {
      user_id: u.id,
      name: 'Wallet',
      category: 'WALLET',
      colors: ['Black'],
      description: 'd'.repeat(25),
      location_id: base.lib.id,
      lost_at: new Date(),
      expires_at: new Date(Date.now() + 80 * DAY),
      ...over,
    },
  });
const rec = (l, f, score, extra = {}) =>
  db.recommendation.create({
    data: {
      lost_item_id: l.id,
      found_item_id: f.id,
      score,
      score_breakdown: {
        explanation: ['Category matches exactly', 'Same location'],
        ...extra,
      },
    },
  });

describe('GET /recommendations', () => {
  it('returns ranked, explained matches for my ACTIVE reports only; no private data', async () => {
    const l = await lost(base.student),
      other = await lost(base.student2),
      closed = await lost(base.student, { status: 'CLOSED' });
    const a = await makeFound(base, { name: 'A' }),
      b = await makeFound(base, { name: 'B' }),
      c = await makeFound(base, { name: 'C', status: 'PENDING_CLAIM' }),
      d = await makeFound(base, { name: 'D' });
    await rec(l, a, 0.61);
    await rec(l, b, 0.95);
    await rec(l, c, 0.9);
    await rec(other, d, 0.99);
    await rec(closed, d, 0.8);
    await rec(l, d, 0.2);
    const r = await as(req.get('/api/v1/recommendations'), base.student);
    expect(r.status).toBe(200);
    expect(r.body.map((x) => x.name)).toEqual(['B', 'A']); // sorted; not-ACTIVE found item, other users', closed reports and <0.3 excluded
    expect(r.body[0]).toMatchObject({
      foundItemId: b.id,
      category: 'WALLET',
      location: 'Main Library',
      score: 0.95,
      explanation: ['Category matches exactly', 'Same location'],
    });
    expect(r.body[0].id).toBeTruthy();
    expect(r.body[0].found_at).toBeTruthy();
    expect(JSON.stringify(r.body)).not.toMatch(/private_details|Meezan|v1:|photo_keys/);
  });
  it('the same found item matched by two of my reports appears once (best score)', async () => {
    const l1 = await lost(base.student),
      l2 = await lost(base.student, { name: 'Wallet 2' });
    const f = await makeFound(base);
    await rec(l1, f, 0.5);
    await rec(l2, f, 0.8);
    const r = (await as(req.get('/api/v1/recommendations'), base.student)).body;
    expect(r).toHaveLength(1);
    expect(r[0].score).toBe(0.8);
  });
});

describe('dashboards return the shapes the frontend renders', () => {
  it('student', async () => {
    const l = await lost(base.student);
    const f = await makeFound(base, { created_at: new Date() });
    await makeFound(base, {
      name: 'Old listing',
      created_at: new Date(Date.now() - 20 * DAY),
    });
    await rec(l, f, 0.9);
    await db.notification.create({
      data: { user_id: base.student.id, type: 'T', title: 't', body: 'b' },
    });
    await db.ownershipClaim.create({
      data: {
        found_item_id: f.id,
        claimant_id: base.student.id,
        status: 'UNDER_REVIEW',
      },
    });
    await makeFound(base, {
      user_id: base.student.id,
      name: 'Mine',
      custody_deadline: new Date(Date.now() + 24 * 3600_000),
    }); // due within 48h
    const d = (await as(req.get('/api/v1/dashboard/student'), base.student)).body;
    expect(d).toMatchObject({
      lostReports: 1,
      foundReports: 1,
      activeClaims: 1,
      unread: 1,
      recommendationsCount: 1,
    });
    expect(d.recommendations[0]).toMatchObject({
      foundItemId: f.id,
      name: 'Black leather wallet',
      score: 0.9,
    });
    expect(d.recentListings.map((x) => x.name)).not.toContain('Old listing'); // "last 7 days"
    expect(d.recentListings.length).toBeLessThanOrEqual(10);
    expect(d.deadlines).toHaveLength(1);
    expect(d.deadlines[0]).toEqual(
      expect.objectContaining({
        name: 'Mine',
        found_on: expect.anything(),
        custody_deadline: expect.anything(),
      }),
    );
    expect(JSON.stringify(d)).not.toMatch(/private_details|Meezan|v1:/);
  });
  it('finder', async () => {
    const a = await makeFound(base),
      b = await makeFound(base, { status: 'TRANSFERRED_TO_ADMIN' });
    await makeFound(base, {
      custody_deadline: new Date(Date.now() + 24 * 3600_000),
    });
    await db.ownershipClaim.create({
      data: {
        found_item_id: a.id,
        claimant_id: base.student.id,
        status: 'UNDER_REVIEW',
      },
    });
    await db.ownershipClaim.create({
      data: {
        found_item_id: b.id,
        claimant_id: base.student2.id,
        status: 'COMPLETED',
      },
    });
    const d = (await as(req.get('/api/v1/dashboard/finder'), base.finder)).body;
    expect(d).toMatchObject({
      claimsOnMyItems: 1,
      deadlineAlerts: 1,
      transferred: 1,
      completedHandovers: 1,
    });
    expect(d.items).toHaveLength(3);
    expect(d.items[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        name: expect.any(String),
        status: expect.any(String),
        custody_deadline: expect.anything(),
      }),
    );
    expect(JSON.stringify(d)).not.toMatch(/private_details|v1:/);
  });
  it('admin: real counts and a deterministic 12-month recovery series', async () => {
    const f = await makeFound(base, { status: 'RETURNED' });
    await makeFound(base);
    await db.ownershipClaim.create({
      data: {
        found_item_id: f.id,
        claimant_id: base.student.id,
        status: 'COMPLETED',
        handover_confirmed_at: new Date(),
      },
    });
    await db.ownershipClaim.create({
      data: {
        found_item_id: f.id,
        claimant_id: base.student2.id,
        status: 'PENDING',
      },
    });
    await db.ownershipClaim.create({
      data: {
        found_item_id: f.id,
        claimant_id: base.finder.id,
        status: 'DISPUTED',
      },
    });
    await db.foundItem.create({
      data: {
        user_id: base.finder.id,
        name: 'x',
        category: 'KEYS',
        colors: [],
        public_description: 'x',
        location_id: base.lib.id,
        found_at: new Date(),
        custody_deadline: new Date(Date.now() - 1000),
        photo_keys: [],
      },
    });
    await db.message.create({
      data: {
        claim_id: db._t.ownershipClaim[0].id,
        sender_id: base.student.id,
        body: 'x',
        is_flagged: true,
      },
    });
    const get = async () => (await as(req.get('/api/v1/dashboard/admin'), base.admin)).body;
    const d = await get();
    expect(d).toMatchObject({
      users: 5,
      found: 3,
      lost: 0,
      returnedThisMonth: 1,
      pendingClaims: 1,
      disputedClaims: 1,
      awaitingTransfer: 1,
      inCustody: 0,
      flagged: 1,
    });
    expect(d.recovery).toHaveLength(12);
    expect(d.recovery[11]).toBe(33); // 1 of 3 found this month was returned
    expect(d.recovery.every((n) => Number.isInteger(n) && n >= 0 && n <= 100)).toBe(true);
    expect((await get()).recovery).toEqual(d.recovery); // no random placeholder data
    expect(d.audit.length).toBeLessThanOrEqual(20);
  });
});

describe('admin tools', () => {
  it('lists users without Google ids; audit log filters and paginates', async () => {
    const users = (await as(req.get('/api/v1/admin/users'), base.admin)).body;
    expect(users).toHaveLength(5);
    expect(JSON.stringify(users)).not.toMatch(/google_id|g-student/);
    for (let i = 0; i < 5; i++) {
      await db.auditLog.create({
        data: {
          action: `A${i}`,
          entity_type: i % 2 ? 'FoundItem' : 'User',
          entity_id: `${i}`,
        },
      });
      await new Promise((r) => setTimeout(r, 2));
    }
    const p1 = (await as(req.get('/api/v1/admin/audit?limit=2'), base.admin)).body;
    expect(p1.items.map((a) => a.action)).toEqual(['A4', 'A3']);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = (await as(req.get(`/api/v1/admin/audit?limit=2&cursor=${p1.nextCursor}`), base.admin)).body;
    expect(p2.items.map((a) => a.action)).toEqual(['A2', 'A1']);
    expect((await as(req.get('/api/v1/admin/audit?entity_type=FoundItem'), base.admin)).body.items.map((a) => a.action)).toEqual([
      'A3',
      'A1',
    ]);
  });
  it('CSV export: right headers, no private columns, spreadsheet formulas neutralised, audited', async () => {
    await makeFound(base, { name: '=HYPERLINK("http://evil","x")' });
    const r = await as(req.get('/api/v1/admin/export?type=found'), base.admin);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="found-/);
    expect(r.text.split('\r\n')[0]).toBe('id,reference_code,name,category,status,found_at,custody_deadline,created_at');
    expect(r.text).toContain('"\'=HYPERLINK');
    expect(r.text).not.toMatch(/private|Meezan|v1:/);
    expect((await as(req.get('/api/v1/admin/export?type=users'), base.admin)).status).toBe(400);
    expect((await as(req.get('/api/v1/admin/export?type=claims&format=json'), base.admin)).status).toBe(200);
    expect(db._t.auditLog.filter((a) => a.action === 'REPORT_EXPORTED')).toHaveLength(2);
  });
  it('admin can deactivate a regular user (and that user is locked out), but not themselves', async () => {
    expect((await as(req.patch(`/api/v1/admin/users/${base.admin.id}`).send({ is_active: false }), base.admin)).status).toBe(409);
    expect((await as(req.patch(`/api/v1/admin/users/${base.student.id}`).send({ is_active: false }), base.admin)).status).toBe(200);
    expect((await as(req.get('/api/v1/dashboard/student'), base.student)).status).toBe(403);
  });
});

describe('DELETE /account', () => {
  it('anonymizes everything personal, deletes files, keeps the user row and audit trail, ends the session', async () => {
    const l = await lost(base.student, {
      description: 'my private story here',
      private_details: encrypt('mark'),
      photo_key: 'uploads/s/l.jpg',
    });
    const f = await makeFound(base, {
      user_id: base.student.id,
      photo_keys: ['uploads/s/f.jpg'],
    });
    const other = await makeFound(base);
    const c = await db.ownershipClaim.create({
      data: {
        found_item_id: other.id,
        claimant_id: base.student.id,
        status: 'UNDER_REVIEW',
        evidence_keys: ['uploads/s/e.pdf'],
        verification_answers: { qa: [{ answer: 'v1:x' }] },
      },
    });
    await db.message.create({
      data: {
        claim_id: c.id,
        sender_id: base.student.id,
        body: 'my phone is private',
      },
    });
    await db.notification.create({
      data: { user_id: base.student.id, type: 'T', title: 'x', body: 'y' },
    });
    for (const k of ['l.jpg', 'f.jpg', 'e.pdf']) globalThis.__objects.set(`uploads/s/${k}`, { body: Buffer.from('x') });
    await db.auditLog.create({
      data: {
        actor_id: base.student.id,
        action: 'LOST_ITEM_CREATED',
        entity_type: 'LostItem',
        entity_id: l.id,
      },
    });
    const { vi } = await import('vitest');
    vi.spyOn(db, '$executeRaw').mockResolvedValue(1);

    const r = await as(req.delete('/api/v1/account'), base.student);
    expect(r.status).toBe(200);
    const u = db._t.user.find((x) => x.id === base.student.id);
    expect(u).toMatchObject({
      name: '[deleted]',
      is_active: false,
      avatar_url: null,
    });
    expect(u.email).toMatch(/^deleted-.*@deleted\.invalid$/);
    expect(u.google_id).toMatch(/^deleted:/);
    expect(db._t.lostItem[0]).toMatchObject({
      description: '[deleted]',
      private_details: null,
      photo_key: null,
    });
    expect(db._t.foundItem.find((x) => x.id === f.id)).toMatchObject({
      public_description: '[deleted]',
      photo_keys: [],
      private_details: null,
    });
    expect(db._t.ownershipClaim[0]).toMatchObject({
      evidence_keys: [],
      verification_answers: {},
    });
    expect(db._t.message[0].body).toBe('[deleted]');
    expect(db._t.notification.filter((n) => n.user_id === base.student.id)).toHaveLength(0);
    expect(globalThis.__objects.size).toBe(0);
    expect(db._t.auditLog.filter((a) => a.actor_id === base.student.id).length).toBeGreaterThanOrEqual(2); // audit trail survives
    expect((await as(req.get('/api/v1/dashboard/student'), base.student)).status).toBe(403); // can no longer act
    vi.restoreAllMocks();
  });
  it('the super-admin account cannot be deleted', async () =>
    expect((await as(req.delete('/api/v1/account'), base.superAdmin)).status).toBe(403));
});
