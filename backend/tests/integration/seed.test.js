import { describe, it, expect, beforeEach } from 'vitest';
import { seed } from '../../prisma/seed.ts';
import { db } from '../helpers/app.js';
import { decrypt } from '../../src/utils/crypto.js';
import { placeholderEmbedding, DIMS } from '../../src/utils/placeholderEmbedding.js';

beforeEach(() => {
  process.env.SEED_ADMIN_EMAIL = 'root@uop.edu.pk';
});

describe('seed data (spec section 17)', () => {
  it('creates the required fixtures', async () => {
    const out = await seed(db, { embeddings: false, recompute: false });
    expect(out).toMatchObject({
      users: 9,
      lost: 5,
      found: 12,
      expired: 2,
      claims: 5,
      categories: 12,
      allCategories: 12,
    });
    const users = db._t.user;
    expect(users.filter((u) => u.is_super_admin)).toHaveLength(1);
    expect(users.find((u) => u.is_super_admin)).toMatchObject({
      email: 'root@uop.edu.pk',
      roles: ['ADMIN'],
    });
    expect(users.filter((u) => u.roles.includes('FINDER'))).toHaveLength(3);
    expect(users.filter((u) => u.roles.length === 1 && u.roles[0] === 'STUDENT_STAFF')).toHaveLength(5);
    expect(users.every((u) => u.google_id.startsWith('seed:'))).toBe(true); // linked on first real Google sign-in
    expect(new Set(db._t.ownershipClaim.map((c) => c.status))).toEqual(
      new Set(['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'DISPUTED']),
    );
    expect(db._t.foundItem.filter((f) => f.custody_deadline < new Date())).toHaveLength(2); // for testing the transfer job
    expect(new Set(db._t.foundItem.map((f) => f.category)).size).toBe(12);
    expect(db._t.locations?.length ?? db._t.campusLocation.length).toBeGreaterThan(5);
  });
  it('encrypts every private field (decryptable by the app, never plaintext in the table)', async () => {
    await seed(db, { embeddings: false, recompute: false });
    for (const f of db._t.foundItem) {
      expect(f.private_details.startsWith('v1:')).toBe(true);
      expect(decrypt(f.private_details).length).toBeGreaterThan(5);
    }
    for (const l of db._t.lostItem) expect(l.private_details.startsWith('v1:')).toBe(true);
    for (const c of db._t.ownershipClaim.filter((x) => x.answers_submitted_at))
      expect(c.verification_answers.qa.every((q) => q.answer.startsWith('v1:'))).toBe(true);
    expect(JSON.stringify(db._t)).not.toMatch(/Meezan bank card and a gym|cat sticker on the lid/i);
  });
  it('item statuses agree with their claims; no claimant claims their own item', async () => {
    await seed(db, { embeddings: false, recompute: false });
    for (const c of db._t.ownershipClaim) {
      const item = db._t.foundItem.find((f) => f.id === c.found_item_id);
      expect(item.user_id).not.toBe(c.claimant_id);
      expect(item.status).toBe(['UNDER_REVIEW', 'APPROVED', 'DISPUTED'].includes(c.status) ? 'PENDING_CLAIM' : 'ACTIVE');
    }
  });
  it('is safe to run twice, and requires SEED_ADMIN_EMAIL', async () => {
    await seed(db, { embeddings: false, recompute: false });
    expect(await seed(db, { embeddings: false, recompute: false })).toEqual({
      skipped: true,
    });
    expect(db._t.foundItem).toHaveLength(14);
    expect(db._t.user).toHaveLength(9);
    delete process.env.SEED_ADMIN_EMAIL;
    db.reset();
    await expect(seed(db, { embeddings: false, recompute: false })).rejects.toThrow(/SEED_ADMIN_EMAIL/);
  });
});

describe('placeholder embeddings', () => {
  it('are deterministic, 768-d, unit length, and rank similar text higher', () => {
    const a = placeholderEmbedding('black leather wallet with cards'),
      b = placeholderEmbedding('black wallet leather cards inside'),
      c = placeholderEmbedding('folding umbrella wooden handle');
    expect(a).toHaveLength(DIMS);
    expect(placeholderEmbedding('black leather wallet with cards')).toEqual(a);
    expect(Math.hypot(...a)).toBeCloseTo(1, 4);
    const cos = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0);
    expect(cos(a, b)).toBeGreaterThan(cos(a, c) + 0.3);
  });
});
