import { describe, it, expect, beforeEach } from 'vitest';
import sharp from 'sharp';
import { makeApp, seedBase, makeFound, db, jpeg, png, lostForm, DAY } from '../helpers/app.js';
import { decrypt } from '../../src/utils/crypto.js';

let req, base;
beforeEach(async () => {
  req = makeApp();
  base = await seedBase();
});

const postLost = async (user, over = {}, { photo = true } = {}) => {
  let r = req.post('/api/v1/items/lost').set('x-test-user', user.id);
  for (const [k, v] of Object.entries(lostForm({ location_id: base.lib.id, ...over }))) r = r.field(k, v);
  if (photo)
    r = r.attach('photo', await jpeg({ exif: { IFD0: { Copyright: 'leaky' } } }), { filename: 'w.jpg', contentType: 'image/jpeg' });
  return r;
};
const postFound = async (user, over = {}, { photos = 1 } = {}) => {
  let r = req.post('/api/v1/items/found').set('x-test-user', user.id);
  const f = {
    ...lostForm({ location_id: base.lib.id }),
    public_description: 'Slim black wallet found near the library entrance',
    private_details: 'Contains a blue Meezan card and a gym card',
    in_possession: 'yes',
    handover_preference: 'MEET',
    ...over,
  };
  delete f.description;
  for (const [k, v] of Object.entries(f)) r = r.field(k, v);
  for (let i = 0; i < photos; i++)
    r = r.attach('photos', await png(), {
      filename: `p${i}.png`,
      contentType: 'image/png',
    });
  return r;
};

describe('lost reports', () => {
  it('creates a report from the exact payload the form sends', async () => {
    const r = await postLost(base.student, {
      private_details: 'Gym card inside, scratch on the back',
      time: '14:30',
    });
    expect(r.status).toBe(201);
    const row = db._t.lostItem[0];
    expect(row).toMatchObject({
      user_id: base.student.id,
      name: 'Black wallet',
      status: 'ACTIVE',
      colors: ['Black'],
    });
    expect(row.private_details.startsWith('v1:')).toBe(true); // encrypted at rest
    expect(decrypt(row.private_details)).toBe('Gym card inside, scratch on the back');
    expect(row.expires_at - Date.now()).toBeGreaterThan(89 * DAY); // auto-expires after 90 days
    expect(row.lost_at.toISOString().slice(11, 16)).toBe('09:30'); // 14:30 campus time (+05:00)
    expect(row.photo_key).toMatch(new RegExp(`^uploads/${base.student.id}/`));
    expect((await sharp(globalThis.__objects.get(row.photo_key).body).metadata()).exif).toBeUndefined();
    expect(globalThis.__jobs).toEqual([{ name: 'PROCESS_LOST_ITEM', data: { id: row.id } }]); // embedding + matching are async
    expect(db._t.auditLog.some((a) => a.action === 'LOST_ITEM_CREATED' && a.actor_id === base.student.id)).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/private_details|v1:|uploads\//);
  });
  it('photo is optional', async () => expect((await postLost(base.student, {}, { photo: false })).status).toBe(201));
  it('validates server-side (400) and blocks ID/card numbers (422)', async () => {
    const bad = await postLost(base.student, {
      name: 'ab',
      description: 'short',
    });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.name).toBeTruthy();
    expect(bad.body.errors.description).toBeTruthy();
    expect((await postLost(base.student, { date: '2999-01-01' })).status).toBe(400);
    const s = await postLost(base.student, {
      private_details: 'my card 4111 1111 1111 1111',
    });
    expect(s.status).toBe(422);
    expect(s.body.message).toMatch(/card number/);
    expect(db._t.lostItem).toHaveLength(0);
  });
  it('rejects a fake image even when labelled image/jpeg', async () => {
    const r = await req
      .post('/api/v1/items/lost')
      .set('x-test-user', base.student.id)
      .field('name', 'Black wallet')
      .field('category', 'WALLET')
      .field('colors', '["Black"]')
      .field('description', 'Slim black leather wallet with a university ID inside')
      .field('location_id', base.lib.id)
      .field('date', new Date().toISOString().slice(0, 10))
      .attach('photo', Buffer.from('<?php evil ?>'), {
        filename: 'x.jpg',
        contentType: 'image/jpeg',
      });
    expect(r.status).toBe(400);
    expect(globalThis.__objects.size).toBe(0);
    expect(db._t.lostItem).toHaveLength(0);
  });
  it('rejects files over 5 MB and non-image MIME types', async () => {
    const big = await req
      .post('/api/v1/items/lost')
      .set('x-test-user', base.student.id)
      .field('name', 'x')
      .attach('photo', Buffer.alloc(5 * 1024 * 1024 + 10), {
        filename: 'b.jpg',
        contentType: 'image/jpeg',
      });
    expect(big.status).toBe(413);
    const pdf = await req
      .post('/api/v1/items/lost')
      .set('x-test-user', base.student.id)
      .field('name', 'x')
      .attach('photo', Buffer.from('%PDF-1.4'), {
        filename: 'a.pdf',
        contentType: 'application/pdf',
      });
    expect(pdf.status).toBe(400);
  });
  it('warns about a likely duplicate (409) and accepts it once confirmed', async () => {
    expect((await postLost(base.student)).status).toBe(201);
    const dup = await postLost(base.student, { name: 'Black wallet!' });
    expect(dup.status).toBe(409);
    expect(dup.body.duplicate).toBe(true);
    expect(
      (
        await postLost(base.student, {
          name: 'Black wallet!',
          confirm_duplicate: 'true',
        })
      ).status,
    ).toBe(201);
    expect((await postLost(base.student2)).status).toBe(201); // other users are unaffected
  });
  it('allows at most 10 active reports (422, not the 409 the form treats as "duplicate")', async () => {
    for (let i = 0; i < 10; i++)
      await db.lostItem.create({
        data: {
          user_id: base.student.id,
          name: `Item ${i}`,
          category: 'KEYS',
          colors: ['Red'],
          description: 'd'.repeat(25),
          location_id: base.lib.id,
          lost_at: new Date(),
          expires_at: new Date(Date.now() + DAY),
        },
      });
    const r = await postLost(base.student, {
      name: 'Totally different thing',
      category: 'LAPTOP',
      description: 'A silver laptop with many stickers on the lid',
    });
    expect(r.status).toBe(422);
    expect(r.body.message).toMatch(/at most 10/);
  });
  it('list "mine" is scoped to the caller and omits private data', async () => {
    await postLost(base.student, { private_details: 'secret mark' });
    await postLost(base.student2);
    const r = await req.get('/api/v1/items/lost/mine').set('x-test-user', base.student.id);
    expect(r.body).toHaveLength(1);
    expect(r.body[0].location).toBe('Main Library');
    expect(JSON.stringify(r.body)).not.toMatch(/secret mark|v1:|private_details|uploads\//);
  });
  it('close / recover / renew / edit, only by the owner', async () => {
    await postLost(base.student);
    const id = db._t.lostItem[0].id;
    const patch = (u, body) => req.patch(`/api/v1/items/lost/${id}`).set('x-test-user', u.id).send(body);
    expect((await patch(base.student2, { status: 'CLOSED' })).status).toBe(404);
    expect((await patch(base.student, { status: 'RECOVERED' })).status).toBe(400); // must say how
    expect((await patch(base.student, { user_id: 'hijack' })).status).toBe(400); // strict schema
    globalThis.__jobs.length = 0;
    expect(
      (
        await patch(base.student, {
          description: 'Slim black wallet, now with a red keyring attached',
        })
      ).status,
    ).toBe(200);
    expect(globalThis.__jobs.map((j) => j.name)).toEqual(['PROCESS_LOST_ITEM']); // re-embed + re-match on edit
    expect((await patch(base.student, { renew: true })).status).toBe(200);
    const done = await patch(base.student, {
      status: 'RECOVERED',
      recovery_method: 'STRANGER',
    });
    expect(done.status).toBe(200);
    expect(db._t.lostItem[0]).toMatchObject({
      status: 'RECOVERED',
      recovery_method: 'STRANGER',
    });
    expect((await patch(base.student, { status: 'CLOSED' })).status).toBe(409); // already closed
    expect((await patch(base.student, { description: 'x'.repeat(30) })).status).toBe(409); // closed reports are read-only
  });
});

describe('found reports', () => {
  it('requires at least one photo; up to 5', async () => {
    expect((await postFound(base.student, {}, { photos: 0 })).status).toBe(400);
    expect((await postFound(base.student, {}, { photos: 6 })).status).toBe(400);
  });
  it('stores deadline = found_at + 7 days, encrypts private details, grants FINDER, queues matching', async () => {
    const r = await postFound(base.student, {
      date: '2026-12-08',
      time: '10:00',
    });
    expect(r.status).toBe(201);
    const row = db._t.foundItem[0];
    expect(row.custody_deadline.getTime() - row.found_at.getTime()).toBe(7 * DAY);
    expect(row.private_details.startsWith('v1:')).toBe(true);
    expect(row.photo_keys).toHaveLength(1);
    expect(row.in_possession).toBe(true);
    expect(row.status).toBe('ACTIVE');
    expect(db._t.user.find((u) => u.id === base.student.id).roles).toContain('FINDER');
    expect(globalThis.__jobs).toEqual([{ name: 'PROCESS_FOUND_ITEM', data: { id: row.id } }]);
    expect(JSON.stringify(r.body)).not.toMatch(/private_details|Meezan|v1:|uploads\//);
  });
  it('blocks NIC/passport/card numbers in public and private fields', async () => {
    expect(
      (
        await postFound(base.student, {
          private_details: 'NIC 17301-1234567-1 on the card',
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await postFound(base.student, {
          public_description: 'Wallet with passport AB1234567 inside it',
        })
      ).status,
    ).toBe(422);
    expect(db._t.foundItem).toHaveLength(0);
    expect(globalThis.__objects.size).toBe(0);
  });
  it('private_details is required (min 10 chars)', async () =>
    expect((await postFound(base.student, { private_details: 'short' })).status).toBe(400));
  it('limits submissions to 5 per hour per user', async () => {
    const s = [];
    for (let i = 0; i < 6; i++) s.push((await postFound(base.finder)).status);
    expect(s).toEqual([201, 201, 201, 201, 201, 429]);
  });
  it('extension: one request, finder only, admin approval adds 48h to the deadline', async () => {
    const item = await makeFound(base);
    const ask = (u) => req.post(`/api/v1/items/found/${item.id}/extension`).set('x-test-user', u.id);
    expect((await ask(base.student)).status).toBe(403);
    expect((await ask(base.finder)).status).toBe(200);
    expect((await ask(base.finder)).status).toBe(409);
    expect(db._t.notification.some((n) => n.user_id === base.admin.id && n.type === 'EXTENSION_REQUESTED')).toBe(true);
    const before = db._t.foundItem[0].custody_deadline.getTime();
    expect((await req.post(`/api/v1/admin/extensions/${item.id}`).set('x-test-user', base.admin.id).send({ approve: true })).status).toBe(
      200,
    );
    expect(db._t.foundItem[0].custody_deadline.getTime()).toBe(before + 48 * 3600_000);
    expect(db._t.notification.some((n) => n.user_id === base.finder.id && n.type === 'EXTENSION_APPROVED')).toBe(true);
  });
  it('suspicious listings can be reported (not your own) and reach the admin', async () => {
    const item = await makeFound(base);
    expect((await req.post(`/api/v1/items/found/${item.id}/report`).set('x-test-user', base.finder.id).send({})).status).toBe(409);
    expect(
      (await req.post(`/api/v1/items/found/${item.id}/report`).set('x-test-user', base.student.id).send({ reason: 'Looks fake' })).status,
    ).toBe(200);
    expect(db._t.foundItem[0]).toMatchObject({
      is_flagged: true,
      flagged_reason: 'Looks fake',
    });
    expect((await req.get('/api/v1/admin/flagged').set('x-test-user', base.admin.id)).body.items).toHaveLength(1);
  });
});

describe('public browse never leaks private data', () => {
  it('search/browse responses are whitelisted and use signed photo URLs', async () => {
    await makeFound(base, {
      private_details: (await import('../../src/utils/crypto.js')).encrypt('SECRET-MARK-XYZ'),
    });
    for (const url of [
      '/api/v1/search',
      '/api/v1/items/found',
      '/api/v1/search?q=wallet',
      '/api/v1/search?category=WALLET&location=Main%20Library',
    ]) {
      const r = await req.get(url);
      expect(r.status).toBe(200);
      expect(r.body).toHaveLength(1);
      const text = JSON.stringify(r.body);
      for (const bad of [
        'private_details',
        'SECRET-MARK',
        'v1:',
        'photo_keys',
        'custody_deadline',
        'reference_code',
        'user_id',
        'embedding',
      ])
        expect(text, `${url} leaks ${bad}`).not.toContain(bad);
      expect(r.body[0].photo_url).toMatch(/^https:\/\//);
    }
  });
  it('filters by category / location and shows only claimable statuses', async () => {
    await makeFound(base);
    await makeFound(base, {
      category: 'KEYS',
      name: 'Toyota keys',
      location_id: base.cafe.id,
    });
    await makeFound(base, { status: 'RETURNED', name: 'Returned thing' });
    await makeFound(base, {
      status: 'TRANSFERRED_TO_ADMIN',
      name: 'In custody',
    });
    const names = async (q) => (await req.get(`/api/v1/search${q}`)).body.map((i) => i.name).sort();
    expect(await names('')).toEqual(['Black leather wallet', 'In custody', 'Toyota keys']);
    expect(await names('?category=KEYS')).toEqual(['Toyota keys']);
    expect(await names('?location=Cafeteria')).toEqual(['Toyota keys']);
  });
  it('synonym search: "mobile" finds a phone', async () => {
    await makeFound(base, {
      name: 'Samsung phone',
      category: 'MOBILE_PHONE',
      public_description: 'Blue phone with a cracked screen protector',
    });
    await makeFound(base, { name: 'Black wallet' });
    expect((await req.get('/api/v1/search?q=mobile')).body.map((i) => i.name)).toEqual(['Samsung phone']);
  });
});
