import { db } from '../lib/db.js';
import { signedUrlOrNull } from '../services/uploads.service.js';
import { THRESHOLD } from '../services/matching.service.js';

export async function list(req, res) {
  const recs = await db.recommendation.findMany({
    where: {
      score: { gte: THRESHOLD },
      lost_item: { user_id: req.user.id, status: 'ACTIVE' },
      found_item: { status: 'ACTIVE' },
    },
    include: { found_item: { include: { location: true } } },
    orderBy: { score: 'desc' },
  });
  const perLost = new Map(),
    seen = new Set(),
    out = [];
  for (const r of recs) {
    // best score per found item, top 10 per lost report
    if (seen.has(r.found_item_id)) continue;
    const n = perLost.get(r.lost_item_id) || 0;
    if (n >= 10) continue;
    perLost.set(r.lost_item_id, n + 1);
    seen.add(r.found_item_id);
    out.push(r);
  }
  const urls = await Promise.all(out.map((r) => signedUrlOrNull(r.found_item.photo_keys[0])));
  res.json(
    out.map((r, i) => ({
      id: r.id,
      foundItemId: r.found_item_id,
      name: r.found_item.name,
      category: r.found_item.category,
      location: r.found_item.location?.name ?? null,
      found_at: r.found_item.found_at,
      score: Number(r.score.toFixed(4)),
      explanation: r.score_breakdown?.explanation ?? [],
      photo_url: urls[i],
    })),
  );
}
