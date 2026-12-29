import { db } from '../lib/db.js';
import { expandTerms } from '../utils/text.js';
import { publicFoundItem } from '../utils/serializers.js';
import { signedUrlOrNull } from '../services/uploads.service.js';

export const PUBLIC_STATUSES = ['ACTIVE', 'PENDING_CLAIM', 'PENDING_ADMIN_DECISION', 'TRANSFERRED_TO_ADMIN'];

/** Public browse (no sign-in). The frontend also runs fuse.js on what comes back. */
export async function search(req, res) {
  const { category, location, q } = req.query;
  const where = { status: { in: PUBLIC_STATUSES } };
  if (category) where.category = String(category);
  if (location) where.location = { name: String(location) };
  const terms = q
    ? expandTerms(String(q).slice(0, 100))
        .split(' ')
        .filter((t) => t.length > 1)
        .slice(0, 8)
    : [];
  if (terms.length)
    where.OR = terms.flatMap((t) => [
      { name: { contains: t, mode: 'insensitive' } },
      { public_description: { contains: t, mode: 'insensitive' } },
      { brand: { contains: t, mode: 'insensitive' } },
    ]);

  const rows = await db.foundItem.findMany({
    where,
    include: { location: true },
    orderBy: { found_at: 'desc' },
    take: 200,
  });
  const urls = await Promise.all(rows.map((r) => signedUrlOrNull(r.photo_keys[0]))); // 15-minute signed URLs; raw storage URLs are never exposed
  res.json(rows.map((r, i) => publicFoundItem(r, { photoUrl: urls[i] })));
}
