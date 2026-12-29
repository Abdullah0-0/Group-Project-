// Runs the matching engine's RAW SQL on a real PostgreSQL (pg_trgm + pgvector). Skipped unless TEST_PG_URL is set:
//   TEST_PG_URL=postgresql://postgres:postgres@localhost:5432/lftest npm test
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { scoreCandidates, recalcForLost, recalcForFound } from '../../src/services/matching.service.js';
import { generateEmbedding, backfillEmbeddings } from '../../src/services/embeddings.service.js';
import { seedBase, makeFound, db, DAY } from '../helpers/app.js';

const run = process.env.TEST_PG_URL ? describe : describe.skip;
const raw = globalThis.__raw;
const vec = (k, noise = 0) => Array.from({ length: 768 }, (_, i) => (i === k ? 1 : noise * Math.sin(i)));
const lit = (v) => `[${v.join(',')}]`;

run('matching engine SQL on real PostgreSQL', () => {
  beforeAll(async () => {
    await raw.pool.query('CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE EXTENSION IF NOT EXISTS vector;');
    await raw.pool.query('DROP TABLE IF EXISTS "LostItem", "FoundItem"');
    await raw.pool.query('CREATE TABLE "LostItem"(id text PRIMARY KEY, embedding vector(768))');
    await raw.pool.query('CREATE TABLE "FoundItem"(id text PRIMARY KEY, embedding vector(768))');
  });
  afterAll(async () => {
    await raw.pool.query('DROP TABLE IF EXISTS "LostItem", "FoundItem"');
  });
  const pgRow = (table, id, emb) =>
    raw.pool.query(
      `INSERT INTO "${table}"(id, embedding) VALUES ($1, $2::vector) ON CONFLICT (id) DO UPDATE SET embedding = EXCLUDED.embedding`,
      [id, emb ? lit(emb) : null],
    );
  const lostObj = (over = {}) => ({
    id: 'L1',
    name: 'Black leather wallet',
    brand: null,
    description: 'Slim black leather wallet with university ID card inside',
    colors: ['Black'],
    category: 'WALLET',
    location_id: 'loc',
    location: { zone: 'Academic' },
    lost_at: new Date(),
    ...over,
  });
  const foundObj = (id, name, desc, over = {}) => ({
    id,
    name,
    brand: null,
    public_description: desc,
    colors: ['Black'],
    category: 'WALLET',
    location_id: 'loc',
    location: { zone: 'Academic' },
    found_at: new Date(),
    status: 'ACTIVE',
    ...over,
  });

  it('without embeddings: ranks the similar item above the dissimilar one using trigram similarity', async () => {
    await pgRow('LostItem', 'L1', null);
    await pgRow('FoundItem', 'A', null);
    await pgRow('FoundItem', 'B', null);
    const res = await scoreCandidates(lostObj(), [
      foundObj('A', 'Black wallet', 'Slim black leather wallet found near the library'),
      foundObj('B', 'Blue umbrella', 'Folding umbrella with a wooden handle'),
    ]);
    const [a, b] = ['A', 'B'].map((id) => res.find((r) => r.found.id === id));
    expect(a.score).toBeGreaterThan(b.score + 0.1);
    expect(a.semanticSource).toBe('trigram');
    expect(a.signals.name).toBeGreaterThan(0.3);
    expect(b.signals.name).toBeLessThan(0.2);
    expect(a.explanation).toContain('Category matches exactly');
  });
  it('synonym expansion lets "mobile" match "phone" through pg_trgm', async () => {
    await pgRow('LostItem', 'L1', null);
    await pgRow('FoundItem', 'P', null);
    const [r] = await scoreCandidates(lostObj({ name: 'Mobile', description: 'mobile' }), [foundObj('P', 'Phone', 'phone')]);
    expect(r.signals.name).toBeGreaterThan(0.9);
  });
  it('with embeddings on both sides: uses pgvector cosine similarity', async () => {
    await pgRow('LostItem', 'L1', vec(3));
    await pgRow('FoundItem', 'A', vec(3, 0.01));
    await pgRow('FoundItem', 'B', vec(200));
    const res = await scoreCandidates(lostObj(), [foundObj('A', 'x', 'y'), foundObj('B', 'x', 'y')]);
    const [a, b] = ['A', 'B'].map((id) => res.find((r) => r.found.id === id));
    expect(a.semanticSource).toBe('embedding');
    expect(a.signals.semantic).toBeGreaterThan(0.95);
    expect(b.signals.semantic).toBeLessThan(0.1);
  });
  it('queues Gemini embedding work instead of calling an embedding provider from Express', async () => {
    const base = await seedBase();
    const lost = await db.lostItem.create({
      data: {
        user_id: base.student.id,
        name: 'Wallet',
        category: 'WALLET',
        colors: ['Black'],
        description: 'A black wallet with a silver zip',
        location_id: base.lib.id,
        lost_at: new Date(),
        expires_at: new Date(),
      },
    });
    expect(await generateEmbedding('lost', lost.id)).toBe(true);
    expect(globalThis.__jobs.some((job) => job.data?.id === lost.id)).toBe(true);
    expect(await backfillEmbeddings()).toMatchObject({ pending: expect.any(Number), queued: expect.any(Number) });
  });

  it('recalcForLost: stores >= 0.3 matches (top 10, explained), removes stale ones, notifies the owner once', async () => {
    const base = await seedBase();
    const lost = await db.lostItem.create({
      data: {
        user_id: base.student.id,
        name: 'Black leather wallet',
        category: 'WALLET',
        colors: ['Black'],
        description: 'Slim black leather wallet with university ID card inside',
        location_id: base.lib.id,
        lost_at: new Date(Date.now() - 2 * DAY),
        expires_at: new Date(Date.now() + 80 * DAY),
      },
    });
    const good = await makeFound(base);
    const far = await makeFound(base, {
      name: 'Black wallet',
      found_at: new Date(Date.now() + 40 * DAY),
    }); // outside the 30-day window
    const laptop = await makeFound(base, {
      category: 'LAPTOP',
      name: 'Dell laptop',
    }); // wrong category
    const claimed = await makeFound(base, { status: 'PENDING_CLAIM' }); // not ACTIVE
    const own = await makeFound(base, { user_id: base.student.id }); // the owner's own found item
    for (const id of [lost.id]) await pgRow('LostItem', id, null);
    for (const f of [good, far, laptop, claimed, own]) await pgRow('FoundItem', f.id, null);
    await db.recommendation.create({
      data: {
        lost_item_id: lost.id,
        found_item_id: far.id,
        score: 0.9,
        score_breakdown: {},
      },
    }); // stale

    const r = await recalcForLost(lost.id);
    const recs = db._t.recommendation.filter((x) => x.lost_item_id === lost.id);
    expect(r.matches).toBe(1);
    expect(recs.map((x) => x.found_item_id)).toEqual([good.id]); // layer-1 filters + stale removal
    expect(recs[0].score).toBeGreaterThanOrEqual(0.3);
    expect(recs[0].score).toBeLessThanOrEqual(1);
    expect(recs[0].score_breakdown.explanation.length).toBeGreaterThan(1);
    expect(JSON.stringify(recs[0].score_breakdown)).not.toMatch(/Meezan|private/i);
    expect(db._t.notification.filter((n) => n.type === 'MATCH_FOUND' && n.user_id === base.student.id)).toHaveLength(1);
    await recalcForLost(lost.id); // second run: no duplicate notification
    expect(db._t.notification.filter((n) => n.type === 'MATCH_FOUND')).toHaveLength(1);
  });

  it('recalcForFound: matches existing lost reports; other users with that category get a category alert', async () => {
    const base = await seedBase();
    const mine = await db.lostItem.create({
      data: {
        user_id: base.student.id,
        name: 'Black leather wallet',
        category: 'WALLET',
        colors: ['Black'],
        description: 'Slim black leather wallet with university ID card inside',
        location_id: base.lib.id,
        lost_at: new Date(Date.now() - DAY),
        expires_at: new Date(Date.now() + 80 * DAY),
      },
    });
    const other = await db.lostItem.create({
      data: {
        user_id: base.student2.id,
        name: 'Zzz',
        category: 'WALLET',
        colors: ['Pink'],
        description: 'q'.repeat(25),
        location_id: base.cafe.id,
        lost_at: new Date(Date.now() - 25 * DAY),
        expires_at: new Date(Date.now() + 80 * DAY),
      },
    });
    const found = await makeFound(base);
    await pgRow('LostItem', mine.id, null);
    await pgRow('LostItem', other.id, null);
    await pgRow('FoundItem', found.id, null);
    await recalcForFound(found.id);
    expect(db._t.recommendation.some((x) => x.lost_item_id === mine.id && x.found_item_id === found.id)).toBe(true);
    expect(db._t.notification.some((n) => n.user_id === base.student.id && n.type === 'MATCH_FOUND')).toBe(true);
    expect(db._t.notification.some((n) => n.user_id === base.student2.id && n.type === 'CATEGORY_ALERT')).toBe(true);
    expect(db._t.notification.some((n) => n.user_id === base.finder.id)).toBe(false); // the finder is never notified about their own item
  });
});

run('seed on real PostgreSQL: pre-generated embeddings + matching produce sensible recommendations', () => {
  it('every seeded item gets a vector and each lost report ranks its intended found item first', async () => {
    const { vi } = await import('vitest');
    const { seed } = await import('../../prisma/seed.ts');
    await raw.pool.query('CREATE EXTENSION IF NOT EXISTS vector');
    await raw.pool.query('DROP TABLE IF EXISTS "LostItem", "FoundItem"');
    await raw.pool.query('CREATE TABLE "LostItem"(id text PRIMARY KEY, embedding vector(768))');
    await raw.pool.query('CREATE TABLE "FoundItem"(id text PRIMARY KEY, embedding vector(768))');
    for (const [m, table] of [
      ['lostItem', 'LostItem'],
      ['foundItem', 'FoundItem'],
    ]) {
      // mirror created ids into real tables
      const orig = db[m].create.bind(db[m]);
      vi.spyOn(db[m], 'create').mockImplementation(async (a) => {
        const r = await orig(a);
        await raw.pool.query(`INSERT INTO "${table}"(id) VALUES ($1)`, [r.id]);
        return r;
      });
    }
    process.env.SEED_ADMIN_EMAIL = 'root@uop.edu.pk';
    await seed(db, { embeddings: true, recompute: true });
    const filled = await raw.pool.query(
      'SELECT (SELECT count(*) FROM "LostItem" WHERE embedding IS NOT NULL)::int AS l, (SELECT count(*) FROM "FoundItem" WHERE embedding IS NOT NULL)::int AS f',
    );
    expect(filled.rows[0]).toEqual({ l: 5, f: 14 });
    const top = (lostName) => {
      const lost = db._t.lostItem.find((l) => l.name === lostName);
      const best = db._t.recommendation.filter((r) => r.lost_item_id === lost.id).sort((a, b) => b.score - a.score)[0];
      return best && db._t.foundItem.find((f) => f.id === best.found_item_id).name;
    };
    expect(top('Black leather wallet')).toBe('Black wallet');
    expect(top('Samsung Galaxy phone')).toBe('Blue Samsung phone');
    expect(top('Dell laptop in black bag')).toBe('Dell laptop bag');
    expect(top('Casio scientific calculator')).toBe('Casio calculator');
    expect(top('University ID card')).toBe('Student ID card');
    expect(db._t.notification.filter((n) => n.type === 'MATCH_FOUND').length).toBeGreaterThanOrEqual(5);
    vi.restoreAllMocks();
  });
});

afterAll(async () => {
  await raw?.end();
}); // close the shared pool once, after every suite in this file
