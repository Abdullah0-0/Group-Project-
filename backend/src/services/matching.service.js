import { db } from '../lib/db.js';
import { expandTerms } from '../utils/text.js';
import { notify } from './notifications.service.js';

export const WEIGHTS = {
  category: 0.25,
  semantic: 0.25,
  name: 0.2,
  location: 0.15,
  date: 0.1,
  color: 0.05,
};
export const THRESHOLD = 0.3;
export const WINDOW_DAYS = 30;
const DAY = 86_400_000;

// ---- pure scoring helpers (unit-tested) -----------------------------------------------------------
export function colorIOU(a = [], b = []) {
  const A = new Set(a.map((c) => c.toLowerCase())),
    B = new Set(b.map((c) => c.toLowerCase()));
  const union = new Set([...A, ...B]).size;
  if (!union) return 0;
  return [...A].filter((c) => B.has(c)).length / union;
}
export const daysApart = (a, b) => Math.abs(new Date(a) - new Date(b)) / DAY;
export const dateProximity = (lostAt, foundAt) => Math.max(0, 1 - daysApart(lostAt, foundAt) / WINDOW_DAYS);
export const locationScore = (lost, found) =>
  lost.location_id === found.location_id ? 1 : lost.location?.zone && lost.location.zone === found.location?.zone ? 0.5 : 0;
export const passesLayer1 = (lost, found) =>
  lost.category === found.category && found.status === 'ACTIVE' && daysApart(lost.lost_at, found.found_at) <= WINDOW_DAYS;

export function composite(s) {
  return (
    WEIGHTS.category * s.category +
    WEIGHTS.semantic * s.semantic +
    WEIGHTS.name * s.name +
    WEIGHTS.location * s.location +
    WEIGHTS.date * s.date +
    WEIGHTS.color * s.color
  );
}

/** Human-readable reasons. Only ever built from public signals, never private fields. */
export function explain(s, { semanticSource = 'embedding' } = {}) {
  const out = ['Category matches exactly'];
  if (s.semantic >= 0.8) out.push('Description is very similar');
  else if (s.semantic >= 0.5) out.push(semanticSource === 'embedding' ? 'Description is somewhat similar' : 'Description shares key words');
  if (s.name >= 0.5) out.push(`Name or brand is similar (${Math.round(s.name * 100)}%)`);
  if (s.location === 1) out.push('Found at the same location');
  else if (s.location === 0.5) out.push('Found in the same campus zone');
  if (s.color === 1) out.push('Colors match');
  else if (s.color > 0) out.push('Some colors match');
  if (s.date >= 0.8) out.push('Found close to the date you lost it');
  return out;
}

// ---- scoring against the database -------------------------------------------------------------------
/** One SQL round-trip: pg_trgm similarity for name/brand + description, pgvector cosine when both embeddings exist. */
async function similarities(lost, candidates) {
  const ids = candidates.map((c) => c.id);
  const names = candidates.map((c) => expandTerms(`${c.name} ${c.brand || ''}`));
  const descs = candidates.map((c) => expandTerms(c.public_description));
  const rows = await db.$queryRaw`
    SELECT t.id,
           similarity(${expandTerms(`${lost.name} ${lost.brand || ''}`)}::text, t.name_terms) AS name_sim,
           similarity(${expandTerms(lost.description)}::text, t.desc_terms) AS desc_sim,
           CASE WHEN fi.embedding IS NOT NULL AND li.embedding IS NOT NULL
                THEN 1 - (fi.embedding <=> li.embedding) END AS cosine
    FROM unnest(${ids}::text[], ${names}::text[], ${descs}::text[]) AS t(id, name_terms, desc_terms)
    JOIN "FoundItem" fi ON fi.id = t.id
    JOIN "LostItem" li ON li.id = ${lost.id}`;
  return new Map(rows.map((r) => [r.id, r]));
}
const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

/** Layer 2 for items that already passed Layer 1. Returns [{ found, score, signals, explanation }]. */
export async function scoreCandidates(lost, candidates) {
  if (!candidates.length) return [];
  const sims = await similarities(lost, candidates);
  return candidates.map((found) => {
    const r = sims.get(found.id) || {};
    const hasCosine = r.cosine !== null && r.cosine !== undefined;
    const signals = {
      category: 1,
      semantic: clamp01(hasCosine ? r.cosine : r.desc_sim), // no embeddings configured -> trigram description similarity
      name: clamp01(r.name_sim),
      location: locationScore(lost, found),
      date: dateProximity(lost.lost_at, found.found_at),
      color: colorIOU(lost.colors, found.colors),
    };
    const score = composite(signals);
    return {
      found,
      score,
      signals,
      explanation: explain(signals, {
        semanticSource: hasCosine ? 'embedding' : 'trigram',
      }),
      semanticSource: hasCosine ? 'embedding' : 'trigram',
    };
  });
}

const breakdownJson = (m) => ({
  signals: m.signals,
  weights: WEIGHTS,
  explanation: m.explanation,
  semantic_source: m.semanticSource,
});

/** Recompute every recommendation for one lost report (runs in a BullMQ job). */
export async function recalcForLost(lostId) {
  const lost = await db.lostItem.findUnique({
    where: { id: lostId },
    include: { location: true },
  });
  if (!lost || lost.status !== 'ACTIVE') return { matches: 0 };
  const from = new Date(lost.lost_at.getTime() - WINDOW_DAYS * DAY),
    to = new Date(lost.lost_at.getTime() + WINDOW_DAYS * DAY);
  const candidates = await db.foundItem.findMany({
    where: {
      category: lost.category,
      status: 'ACTIVE',
      found_at: { gte: from, lte: to },
      user_id: { not: lost.user_id },
    },
    include: { location: true },
  });
  const matches = (await scoreCandidates(lost, candidates))
    .filter((m) => m.score >= THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  const existing = new Set(
    (
      await db.recommendation.findMany({
        where: { lost_item_id: lostId },
        select: { found_item_id: true },
      })
    ).map((r) => r.found_item_id),
  );
  for (const m of matches) {
    await db.recommendation.upsert({
      where: {
        lost_item_id_found_item_id: {
          lost_item_id: lostId,
          found_item_id: m.found.id,
        },
      },
      create: {
        lost_item_id: lostId,
        found_item_id: m.found.id,
        score: m.score,
        score_breakdown: breakdownJson(m),
      },
      update: { score: m.score, score_breakdown: breakdownJson(m) },
    });
  }
  await db.recommendation.deleteMany({
    where: {
      lost_item_id: lostId,
      found_item_id: { notIn: matches.map((m) => m.found.id) },
    },
  });
  for (const m of matches.filter((x) => !existing.has(x.found.id)).slice(0, 3)) {
    await notify(lost.user_id, {
      type: 'MATCH_FOUND',
      title: 'New match found',
      body: `"${m.found.name}" may be your "${lost.name}" (${Math.round(m.score * 100)}% match).`,
      link: '/recommendations',
    });
  }
  return { matches: matches.length };
}

/** A new found item arrived: score it against every lost report that passes Layer 1. */
export async function recalcForFound(foundId) {
  const found = await db.foundItem.findUnique({
    where: { id: foundId },
    include: { location: true },
  });
  if (!found || found.status !== 'ACTIVE') return { matched: 0 };
  const from = new Date(found.found_at.getTime() - WINDOW_DAYS * DAY),
    to = new Date(found.found_at.getTime() + WINDOW_DAYS * DAY);
  const losts = await db.lostItem.findMany({
    where: {
      category: found.category,
      status: 'ACTIVE',
      lost_at: { gte: from, lte: to },
      user_id: { not: found.user_id },
    },
    include: { location: true },
  });
  const notified = new Set();
  for (const lost of losts) {
    const [m] = await scoreCandidates(lost, [found]);
    if (!m || m.score < THRESHOLD) continue;
    await db.recommendation.upsert({
      where: {
        lost_item_id_found_item_id: {
          lost_item_id: lost.id,
          found_item_id: found.id,
        },
      },
      create: {
        lost_item_id: lost.id,
        found_item_id: found.id,
        score: m.score,
        score_breakdown: breakdownJson(m),
      },
      update: { score: m.score, score_breakdown: breakdownJson(m) },
    });
    if (!notified.has(lost.user_id)) {
      notified.add(lost.user_id);
      await notify(lost.user_id, {
        type: 'MATCH_FOUND',
        title: 'New match found',
        body: `"${found.name}" may be your "${lost.name}" (${Math.round(m.score * 100)}% match).`,
        link: '/recommendations',
      });
    }
  }
  // Spec: also tell everyone with an active report in this category (those already told about a match are skipped).
  const others = await db.lostItem.findMany({
    where: {
      category: found.category,
      status: 'ACTIVE',
      user_id: { notIn: [found.user_id, ...notified] },
    },
    select: { user_id: true },
    distinct: ['user_id'],
  });
  for (const o of others)
    await notify(o.user_id, {
      type: 'CATEGORY_ALERT',
      title: 'New item in a category you reported',
      body: `A new found item was added: "${found.name}".`,
      link: '/browse',
    });
  return { matched: notified.size, categoryAlerts: others.length };
}
