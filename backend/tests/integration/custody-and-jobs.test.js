import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeApp, seedBase, makeFound, db, DAY } from '../helpers/app.js';
import { processExpiredItems, warnApproachingDeadlines, alertStaleHandovers } from '../../src/services/custody.service.js';
import { runCustodyJob } from '../../src/jobs/checkCustodyDeadlines.js';
import { runRetentionJob } from '../../src/jobs/anonymizeExpired.js';
import { encrypt } from '../../src/utils/crypto.js';

let base;
beforeEach(async () => {
  base = await seedBase();
});
const expired = (over = {}) =>
  makeFound(base, {
    custody_deadline: new Date(Date.now() - 3600_000),
    ...over,
  });
const claim = (item, status, over = {}) =>
  db.ownershipClaim.create({
    data: {
      found_item_id: item.id,
      claimant_id: base.student.id,
      status,
      ...over,
    },
  });
const audits = (a) => db._t.auditLog.filter((x) => x.action === a);

describe('7-day administration transfer (spec section 9)', () => {
  it('ACTIVE item with no claims is transferred: custody record, status, notifications and audit entry', async () => {
    const item = await expired();
    const s = await processExpiredItems();
    expect(s).toMatchObject({ checked: 1, transferred: 1, failed: 0 });
    expect(db._t.foundItem[0].status).toBe('TRANSFERRED_TO_ADMIN');
    expect(db._t.administrationCustody).toHaveLength(1);
    expect(db._t.administrationCustody[0]).toMatchObject({
      found_item_id: item.id,
      status: 'HELD',
      custody_notes: 'Auto-transferred at deadline',
    });
    expect(db._t.notification.some((n) => n.user_id === base.finder.id && n.type === 'ITEM_TRANSFERRED')).toBe(true);
    expect(
      db._t.notification.filter((n) => n.type === 'ITEM_TRANSFERRED' && [base.admin.id, base.superAdmin.id].includes(n.user_id)),
    ).toHaveLength(2);
    expect(audits('ITEM_AUTO_TRANSFERRED')).toHaveLength(1);
  });
  it('is idempotent: running it twice, or racing an existing custody record, never duplicates', async () => {
    await expired();
    await processExpiredItems();
    const again = await processExpiredItems();
    expect(again.checked).toBe(0);
    expect(db._t.administrationCustody).toHaveLength(1);
    const racy = await expired({ name: 'Racy' });
    await db.administrationCustody.create({ data: { found_item_id: racy.id } }); // another worker got there first
    const s = await processExpiredItems();
    expect(s).toMatchObject({ skipped: 1, transferred: 0 });
    expect(db._t.administrationCustody).toHaveLength(2);
    expect(db._t.notification.filter((n) => n.type === 'ITEM_TRANSFERRED' && n.body.includes('Racy'))).toHaveLength(0); // nobody is notified twice
  });
  it('item with an open claim is flagged for admin, NOT transferred', async () => {
    for (const st of ['UNDER_REVIEW', 'DISPUTED', 'PENDING']) {
      const item = await expired({
        status: 'PENDING_CLAIM',
        name: `item-${st}`,
      });
      await claim(item, st);
    }
    const s = await processExpiredItems();
    expect(s).toMatchObject({ flagged: 3, transferred: 0 });
    expect(db._t.foundItem.every((i) => i.status === 'PENDING_ADMIN_DECISION')).toBe(true);
    expect(db._t.administrationCustody).toHaveLength(0);
    expect(db._t.notification.some((n) => n.type === 'ITEM_NEEDS_DECISION')).toBe(true);
  });
  it('APPROVED claim awaiting handover: deadline extended 48h and admins alerted', async () => {
    const item = await expired({ status: 'PENDING_CLAIM' });
    await claim(item, 'APPROVED');
    const before = Date.now();
    expect(await processExpiredItems()).toMatchObject({ extended: 1 });
    const d = db._t.foundItem[0].custody_deadline.getTime();
    expect(d).toBeGreaterThanOrEqual(before + 48 * 3600_000 - 1000);
    expect(d).toBeLessThanOrEqual(Date.now() + 48 * 3600_000);
    expect(db._t.foundItem[0].status).toBe('PENDING_CLAIM');
    expect(db._t.administrationCustody).toHaveLength(0);
    expect(db._t.notification.some((n) => n.type === 'HANDOVER_PENDING' && n.user_id === base.admin.id)).toBe(true);
  });
  it('leaves returned and not-yet-due items alone, and respects an extended deadline', async () => {
    await expired({ status: 'RETURNED' });
    await makeFound(base, { custody_deadline: new Date(Date.now() + DAY) });
    expect(await processExpiredItems()).toMatchObject({ checked: 0 });
    expect(db._t.foundItem.map((i) => i.status).sort()).toEqual(['ACTIVE', 'RETURNED']);
  });
  it('one failing item does not stop the others, and the failure is audited', async () => {
    await expired({ name: 'A' });
    await expired({ name: 'B' });
    vi.spyOn(db.administrationCustody, 'createMany').mockRejectedValueOnce(new Error('boom'));
    const s = await processExpiredItems();
    expect(s).toMatchObject({ failed: 1, transferred: 1 });
    expect(audits('CUSTODY_ITEM_FAILED')).toHaveLength(1);
    vi.restoreAllMocks();
  });
  it('sends one 48-hour warning per item, and one overdue-handover alert per claim', async () => {
    await makeFound(base, {
      custody_deadline: new Date(Date.now() + 24 * 3600_000),
    });
    expect(await warnApproachingDeadlines()).toBe(1);
    expect(await warnApproachingDeadlines()).toBe(0);
    expect(db._t.notification.filter((n) => n.type === 'DEADLINE_WARNING' && n.user_id === base.finder.id)).toHaveLength(1);
    const item = await makeFound(base);
    await claim(item, 'APPROVED', {
      reviewed_at: new Date(Date.now() - 3 * DAY),
    });
    expect(await alertStaleHandovers()).toBe(1);
    expect(await alertStaleHandovers()).toBe(0);
    expect(db._t.notification.filter((n) => n.type === 'HANDOVER_OVERDUE')).toHaveLength(2); // both admins, once
  });
  it('every run is logged to the audit log; failures are logged and re-thrown for BullMQ retries', async () => {
    await expired();
    await runCustodyJob();
    expect(audits('JOB_RUN')[0]).toMatchObject({
      entity_id: 'CHECK_CUSTODY_DEADLINES',
      new_value: expect.objectContaining({ transferred: 1 }),
    });
    vi.spyOn(db.foundItem, 'findMany').mockRejectedValueOnce(new Error('db down'));
    await expect(runCustodyJob()).rejects.toThrow('db down');
    expect(audits('JOB_FAILED')[0].new_value).toEqual({ error: 'db down' });
    vi.restoreAllMocks();
  });
  it('admins can run the job on demand (README: run the transfer job manually)', async () => {
    await expired();
    const r = await makeApp().post('/api/v1/admin/jobs/custody').set('x-test-user', base.admin.id);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, transferred: 1 });
  });
  it('transferred items stay searchable and visible in the admin custody list', async () => {
    await expired();
    await processExpiredItems();
    const req = makeApp();
    expect((await req.get('/api/v1/search')).body.map((i) => i.status)).toEqual(['TRANSFERRED_TO_ADMIN']);
    const list = (await req.get('/api/v1/admin/custody').set('x-test-user', base.admin.id)).body;
    expect(list[0]).toMatchObject({
      status: 'HELD',
      found_item: { name: 'Black leather wallet' },
    });
    const upd = await req
      .patch(`/api/v1/admin/custody/${list[0].id}`)
      .set('x-test-user', base.admin.id)
      .send({ custody_location: 'Cabinet 3', status: 'CLAIMED' });
    expect(upd.body).toMatchObject({
      custody_location: 'Cabinet 3',
      status: 'CLAIMED',
      received_by: base.admin.id,
    });
  });
});

describe('data retention job (spec section 16)', () => {
  const old = (model, id, field, days) => {
    db._t[model].find((r) => r.id === id)[field] = new Date(Date.now() - days * DAY);
  };
  beforeEach(() => vi.spyOn(db, '$executeRaw').mockResolvedValue(1));

  it('auto-closes expired reports, anonymizes per the schedule, deletes files, keeps statistics fields', async () => {
    const mkLost = (over) =>
      db.lostItem.create({
        data: {
          user_id: base.student.id,
          name: 'Wallet',
          category: 'WALLET',
          colors: ['Black'],
          description: 'secret description here',
          location_id: base.lib.id,
          lost_at: new Date(),
          expires_at: new Date(Date.now() + DAY),
          private_details: encrypt('mark'),
          photo_key: 'uploads/u/a.jpg',
          ...over,
        },
      });
    globalThis.__objects.set('uploads/u/a.jpg', { body: Buffer.from('x') });
    const stale = await mkLost({
      status: 'ACTIVE',
      expires_at: new Date(Date.now() - DAY),
    });
    const closedOld = await mkLost({ status: 'CLOSED' });
    old('lostItem', closedOld.id, 'updated_at', 91);
    const closedRecent = await mkLost({ status: 'CLOSED' });
    old('lostItem', closedRecent.id, 'updated_at', 30);

    const cust = await makeFound(base, {
      status: 'TRANSFERRED_TO_ADMIN',
      photo_keys: ['uploads/u/b.jpg'],
    });
    await db.administrationCustody.create({ data: { found_item_id: cust.id } });
    old('administrationCustody', db._t.administrationCustody[0].id, 'transferred_at', 366);
    globalThis.__objects.set('uploads/u/b.jpg', { body: Buffer.from('x') });
    const doneClaim = await claim(await makeFound(base), 'COMPLETED', {
      evidence_keys: ['uploads/u/c.pdf'],
      verification_answers: { qa: [{ answer: 'v1:x' }] },
      handover_confirmed_at: new Date(Date.now() - 181 * DAY),
    });
    globalThis.__objects.set('uploads/u/c.pdf', { body: Buffer.from('x') });
    await db.auditLog.create({
      data: { action: 'OLD', entity_type: 'X', entity_id: '1' },
    });
    old('auditLog', db._t.auditLog[0].id, 'created_at', 800);
    await db.auditLog.create({
      data: { action: 'RECENT', entity_type: 'X', entity_id: '2' },
    });

    const out = await runRetentionJob();
    expect(out).toMatchObject({
      autoClosed: 1,
      lostAnonymized: 1,
      claimsAnonymized: 1,
      foundAnonymized: 1,
      auditDeleted: 1,
    });
    expect(db._t.lostItem.find((l) => l.id === stale.id).status).toBe('CLOSED');
    expect(db._t.notification.some((n) => n.type === 'REPORT_EXPIRED' && n.user_id === base.student.id)).toBe(true);
    const a = db._t.lostItem.find((l) => l.id === closedOld.id);
    expect(a).toMatchObject({
      description: '[deleted]',
      name: '[deleted]',
      private_details: null,
      photo_key: null,
      category: 'WALLET',
      status: 'CLOSED',
    }); // stats fields kept
    expect(db._t.lostItem.find((l) => l.id === closedRecent.id).description).toBe('secret description here');
    expect(db._t.foundItem.find((f) => f.id === cust.id)).toMatchObject({
      public_description: '[deleted]',
      private_details: null,
      photo_keys: [],
      status: 'TRANSFERRED_TO_ADMIN',
    });
    expect(db._t.ownershipClaim.find((c) => c.id === doneClaim.id)).toMatchObject({ verification_answers: {}, evidence_keys: [] });
    expect(globalThis.__objects.size).toBe(0);
    expect(db._t.auditLog.map((x) => x.action)).toContain('RECENT');
    expect(db._t.auditLog.map((x) => x.action)).not.toContain('OLD');
    expect(await runRetentionJob()).toMatchObject({ lostAnonymized: 0 }); // safe to re-run
  });
});
