import { db } from '../lib/db.js';
import { audit } from '../services/audit.service.js';
import { keyFromFileId, presignGetSafe, ITEM_PHOTOS_BUCKET, CLAIM_EVIDENCE_BUCKET } from '../services/uploads.service.js';
import { httpError } from '../middleware/errorHandler.js';
import { PUBLIC_STATUSES } from './search.controller.js';

/** GET /api/v1/files/:fileId/url — re-checks authorization on every call, then returns a 15-minute signed URL. */
export async function signedUrl(req, res) {
  const key = keyFromFileId(req.params.fileId);
  if (!key) throw httpError(404, 'File not found');
  const isAdmin = req.user.roles.includes('ADMIN');

  const [evidence, found, lost] = await Promise.all([
    db.ownershipClaim.findFirst({
      where: { evidence_keys: { has: key } },
      select: { id: true },
    }),
    db.foundItem.findFirst({
      where: { photo_keys: { has: key } },
      select: { user_id: true, status: true },
    }),
    db.lostItem.findFirst({
      where: { photo_key: key },
      select: { user_id: true },
    }),
  ]);
  let allowed = false;
  if (evidence)
    allowed = isAdmin; // claim evidence: admins only
  else if (found)
    allowed = isAdmin || found.user_id === req.user.id || PUBLIC_STATUSES.includes(found.status); // listing photos are public while listed
  else if (lost) allowed = isAdmin || lost.user_id === req.user.id;
  if (!evidence && !found && !lost) throw httpError(404, 'File not found');
  if (!allowed) throw httpError(403, 'You do not have access to this file');

  const url = await presignGetSafe(key, evidence ? CLAIM_EVIDENCE_BUCKET : ITEM_PHOTOS_BUCKET);
  if (evidence)
    await audit({
      req,
      action: 'EVIDENCE_ACCESSED',
      entityType: 'OwnershipClaim',
      entityId: evidence.id,
      claimId: evidence.id,
    });
  res.json({
    url,
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  });
}
