import { db } from '../lib/db.js';
import { deleteFiles, ITEM_PHOTOS_BUCKET, CLAIM_EVIDENCE_BUCKET } from './uploads.service.js';

// Never hard delete (audit_logs reference users). Replace PII, null private fields, keep category/location/dates/status for statistics.
export async function anonymizeLostItems(where) {
  const items = await db.lostItem.findMany({
    where: { ...where, NOT: { description: '[deleted]' } },
    select: { id: true, photo_key: true },
  });
  if (!items.length) return 0;
  await deleteFiles(items.map((i) => i.photo_key), ITEM_PHOTOS_BUCKET);
  await db.lostItem.updateMany({
    where: { id: { in: items.map((i) => i.id) } },
    data: {
      name: '[deleted]',
      description: '[deleted]',
      brand: null,
      private_details: null,
      photo_key: null,
    },
  });
  await db.$executeRaw`UPDATE "LostItem" SET embedding = NULL WHERE id = ANY(${items.map((i) => i.id)}::text[])`;
  await db.recommendation.deleteMany({
    where: { lost_item_id: { in: items.map((i) => i.id) } },
  });
  return items.length;
}

export async function anonymizeFoundItems(where) {
  const items = await db.foundItem.findMany({
    where: { ...where, NOT: { public_description: '[deleted]' } },
    select: { id: true, photo_keys: true },
  });
  if (!items.length) return 0;
  await deleteFiles(items.flatMap((i) => i.photo_keys), ITEM_PHOTOS_BUCKET);
  await db.foundItem.updateMany({
    where: { id: { in: items.map((i) => i.id) } },
    data: {
      name: '[deleted]',
      public_description: '[deleted]',
      brand: null,
      private_details: null,
      photo_keys: [],
    },
  });
  await db.$executeRaw`UPDATE "FoundItem" SET embedding = NULL WHERE id = ANY(${items.map((i) => i.id)}::text[])`;
  await db.recommendation.deleteMany({
    where: { found_item_id: { in: items.map((i) => i.id) } },
  });
  return items.length;
}

export async function anonymizeClaims(where) {
  const claims = await db.ownershipClaim.findMany({
    where,
    select: { id: true, evidence_keys: true },
  });
  if (!claims.length) return 0;
  await deleteFiles(claims.flatMap((c) => c.evidence_keys), CLAIM_EVIDENCE_BUCKET);
  await db.ownershipClaim.updateMany({
    where: { id: { in: claims.map((c) => c.id) } },
    data: { verification_answers: {}, evidence_keys: [], admin_notes: null },
  });
  return claims.length;
}

/** Account deletion (DELETE /api/v1/account). Messages are replaced too: they are free text written by the user. */
export async function anonymizeUser(userId) {
  await anonymizeLostItems({ user_id: userId });
  await anonymizeFoundItems({ user_id: userId });
  await anonymizeClaims({ claimant_id: userId });
  await db.message.updateMany({
    where: { sender_id: userId },
    data: { body: '[deleted]' },
  });
  await db.notification.deleteMany({ where: { user_id: userId } });
  await db.user.update({
    where: { id: userId },
    data: {
      name: '[deleted]',
      email: `deleted-${userId}@deleted.invalid`,
      avatar_url: null,
      google_id: `deleted:${userId}`,
      is_active: false,
    },
  });
}
