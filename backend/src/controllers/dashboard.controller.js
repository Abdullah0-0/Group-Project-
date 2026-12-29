import { db } from '../lib/db.js';
import { publicFoundItem } from '../utils/serializers.js';
import { THRESHOLD } from '../services/matching.service.js';
import { PUBLIC_STATUSES } from './search.controller.js';

const HOUR = 3_600_000,
  DAY = 24 * HOUR;

/** Percent of found items reported in each of the last 12 months that ended up RETURNED (oldest first). */
export function monthlyRecovery(rows, now = new Date()) {
  const buckets = Array.from({ length: 12 }, () => ({ found: 0, returned: 0 }));
  for (const r of rows) {
    const d = new Date(r.created_at);
    const idx = 11 - ((now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth()));
    if (idx < 0 || idx > 11) continue;
    buckets[idx].found++;
    if (r.status === 'RETURNED') buckets[idx].returned++;
  }
  return buckets.map((b) => (b.found ? Math.round((b.returned / b.found) * 100) : 0));
}

export async function student(req, res) {
  const uid = req.user.id,
    now = new Date();
  const recWhere = {
    score: { gte: THRESHOLD },
    lost_item: { user_id: uid, status: 'ACTIVE' },
    found_item: { status: 'ACTIVE' },
  };
  const [lostReports, foundReports, activeClaims, unread, recCount, recs, recent, deadlines] = await Promise.all([
    db.lostItem.count({ where: { user_id: uid, status: 'ACTIVE' } }),
    db.foundItem.count({ where: { user_id: uid } }),
    db.ownershipClaim.count({
      where: { claimant_id: uid, status: { in: ['PENDING', 'UNDER_REVIEW'] } },
    }),
    db.notification.count({ where: { user_id: uid, is_read: false } }),
    db.recommendation.count({ where: recWhere }),
    db.recommendation.findMany({
      where: recWhere,
      orderBy: { score: 'desc' },
      take: 5,
      include: { found_item: { include: { location: true } } },
    }),
    db.foundItem.findMany({
      where: {
        status: { in: PUBLIC_STATUSES },
        created_at: { gte: new Date(now - 7 * DAY) },
      },
      orderBy: { created_at: 'desc' },
      take: 10,
      include: { location: true },
    }),
    db.foundItem.findMany({
      where: {
        user_id: uid,
        status: 'ACTIVE',
        custody_deadline: { gt: now, lte: new Date(now.getTime() + 48 * HOUR) },
      },
      orderBy: { custody_deadline: 'asc' },
      select: { id: true, name: true, found_at: true, custody_deadline: true },
    }),
  ]);
  res.json({
    lostReports,
    foundReports,
    activeClaims,
    unread,
    recommendationsCount: recCount,
    recommendations: recs.map((r) => ({
      id: r.id,
      foundItemId: r.found_item_id,
      name: r.found_item.name,
      category: r.found_item.category,
      location: r.found_item.location?.name ?? null,
      found_at: r.found_item.found_at,
      score: Number(r.score.toFixed(4)),
      explanation: r.score_breakdown?.explanation ?? [],
    })),
    recentListings: recent.map((i) => publicFoundItem(i)),
    deadlines: deadlines.map((d) => ({
      id: d.id,
      name: d.name,
      found_on: d.found_at,
      custody_deadline: d.custody_deadline,
    })),
  });
}

export async function finder(req, res) {
  const uid = req.user.id,
    now = new Date();
  const items = await db.foundItem.findMany({
    where: { user_id: uid },
    orderBy: { created_at: 'desc' },
    include: {
      location: true,
      claims: { where: { status: 'UNDER_REVIEW' }, select: { id: true } },
    },
  });
  const completed = await db.ownershipClaim.count({
    where: { found_item: { user_id: uid }, status: 'COMPLETED' },
  });
  res.json({
    items: items.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      status: i.status,
      location: i.location?.name ?? null,
      found_at: i.found_at,
      custody_deadline: i.custody_deadline,
      extension_status: i.extension_status,
      reference_code: i.reference_code,
      claims_under_review: i.claims.length,
    })),
    claimsOnMyItems: items.reduce((n, i) => n + i.claims.length, 0),
    deadlineAlerts: items.filter(
      (i) => i.status === 'ACTIVE' && i.custody_deadline > now && i.custody_deadline <= new Date(now.getTime() + 48 * HOUR),
    ).length,
    transferred: items.filter((i) => i.status === 'TRANSFERRED_TO_ADMIN').length,
    completedHandovers: completed,
  });
}

export async function admin(_req, res) {
  const now = new Date(),
    monthStart = new Date(now.getFullYear(), now.getMonth(), 1),
    yearAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const [
    users,
    lost,
    found,
    returnedThisMonth,
    pendingClaims,
    disputedClaims,
    awaitingTransfer,
    inCustody,
    flaggedMsgs,
    flaggedItems,
    audit,
    recoveryRows,
  ] = await Promise.all([
    db.user.count(),
    db.lostItem.count(),
    db.foundItem.count(),
    db.ownershipClaim.count({
      where: {
        status: 'COMPLETED',
        handover_confirmed_at: { gte: monthStart },
      },
    }),
    db.ownershipClaim.count({ where: { status: 'PENDING' } }),
    db.ownershipClaim.count({ where: { status: 'DISPUTED' } }),
    db.foundItem.count({
      where: { custody_deadline: { lte: now }, status: 'ACTIVE' },
    }),
    db.administrationCustody.count({ where: { status: 'HELD' } }),
    db.message.count({ where: { is_flagged: true } }),
    db.foundItem.count({ where: { is_flagged: true } }),
    db.auditLog.findMany({
      orderBy: { created_at: 'desc' },
      take: 20,
      select: {
        id: true,
        action: true,
        entity_type: true,
        entity_id: true,
        created_at: true,
      },
    }),
    db.foundItem.findMany({
      where: { created_at: { gte: yearAgo } },
      select: { created_at: true, status: true },
    }),
  ]);
  res.json({
    users,
    lost,
    found,
    returnedThisMonth,
    pendingClaims,
    disputedClaims,
    awaitingTransfer,
    inCustody,
    flagged: flaggedMsgs + flaggedItems,
    recovery: monthlyRecovery(recoveryRows, now),
    audit,
  });
}
