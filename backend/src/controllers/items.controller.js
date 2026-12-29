import { db } from '../lib/db.js';
import { audit } from '../services/audit.service.js';
import { processAndStore } from '../services/uploads.service.js';
import { encrypt } from '../utils/crypto.js';
import { toInstant } from '../utils/schemas.js';
import { trigramSimilarity } from '../utils/text.js';
import { ownLostItem, ownFoundItem } from '../utils/serializers.js';
import { enqueueLostItem, enqueueFoundItem } from '../jobs/queue.js';
import { requestExtension } from '../services/custody.service.js';
import { notifyAdmins } from '../services/notifications.service.js';
import { httpError } from '../middleware/errorHandler.js';

const DAY = 86_400_000;
const include = { location: true };

// ---------------- lost ----------------
export async function listLostMine(req, res) {
  const rows = await db.lostItem.findMany({
    where: { user_id: req.user.id },
    include,
    orderBy: { created_at: 'desc' },
  });
  res.json(rows.map(ownLostItem));
}

export async function createLost(req, res) {
  const v = req.valid,
    userId = req.user.id;
  if (
    (await db.lostItem.count({
      where: { user_id: userId, status: 'ACTIVE' },
    })) >= 10
  ) {
    // 422, not 409: the form treats 409 as "possible duplicate"
    throw httpError(422, 'You can have at most 10 active lost reports. Close one before adding another.');
  }
  if (v.confirm_duplicate !== 'true') {
    const recent = await db.lostItem.findMany({
      where: {
        user_id: userId,
        status: 'ACTIVE',
        category: v.category,
        created_at: { gte: new Date(Date.now() - 7 * DAY) },
      },
      select: { name: true, description: true },
    });
    if (recent.some((r) => trigramSimilarity(r.name, v.name) >= 0.6 || trigramSimilarity(r.description, v.description) >= 0.75)) {
      return res.status(409).json({
        message: 'This looks like a report you already made this week.',
        duplicate: true,
      });
    }
  }
  const [photoKey] = await processAndStore(req.files, userId);
  const item = await db.lostItem.create({
    data: {
      user_id: userId,
      name: v.name,
      category: v.category,
      colors: v.colors,
      brand: v.brand ?? null,
      description: v.description,
      location_id: v.location_id,
      lost_at: toInstant(v.date, v.time),
      photo_key: photoKey ?? null,
      private_details: encrypt(v.private_details),
      expires_at: new Date(Date.now() + 90 * DAY),
    },
    include,
  });
  await audit({
    req,
    action: 'LOST_ITEM_CREATED',
    entityType: 'LostItem',
    entityId: item.id,
    newValue: { name: item.name, category: item.category },
  });
  await enqueueLostItem(item.id); // embedding + matching run in the background
  res.status(201).json(ownLostItem(item));
}

export async function patchLost(req, res) {
  const v = req.valid;
  const item = await db.lostItem.findUnique({ where: { id: req.params.id } });
  if (!item || item.user_id !== req.user.id) throw httpError(404, 'Report not found');
  const data = {};

  if (v.renew) {
    if (item.status !== 'ACTIVE') throw httpError(409, 'Only active reports can be renewed');
    data.expires_at = new Date(Date.now() + 90 * DAY);
  }
  if (v.status) {
    if (item.status !== 'ACTIVE') throw httpError(409, `This report is already ${item.status.toLowerCase()}`);
    if (v.status === 'RECOVERED' && !v.recovery_method) throw httpError(400, 'Tell us how you recovered it');
    data.status = v.status;
    if (v.recovery_method) data.recovery_method = v.recovery_method;
  }
  const edits = ['name', 'colors', 'brand', 'description', 'private_details', 'location_id'].filter((k) => v[k] !== undefined);
  if (edits.length) {
    if (item.status !== 'ACTIVE') throw httpError(409, 'Only active reports can be edited');
    for (const k of edits) data[k] = k === 'private_details' ? encrypt(v[k]) : v[k];
  }
  if (!Object.keys(data).length) throw httpError(400, 'Nothing to update');

  const updated = await db.lostItem.update({
    where: { id: item.id },
    data,
    include,
  });
  await audit({
    req,
    action: 'LOST_ITEM_UPDATED',
    entityType: 'LostItem',
    entityId: item.id,
    oldValue: { status: item.status },
    newValue: {
      status: updated.status,
      fields: Object.keys(data).filter((k) => k !== 'private_details'),
    },
  });
  if (['name', 'description', 'brand', 'colors', 'location_id'].some((k) => data[k] !== undefined)) await enqueueLostItem(item.id); // regenerate embedding + recommendations
  res.json(ownLostItem(updated));
}

// ---------------- found ----------------
export async function listFoundMine(req, res) {
  const rows = await db.foundItem.findMany({
    where: { user_id: req.user.id },
    include,
    orderBy: { created_at: 'desc' },
  });
  res.json(rows.map(ownFoundItem));
}

export async function createFound(req, res) {
  const v = req.valid,
    userId = req.user.id;
  if (!req.files?.length) throw httpError(400, 'Add at least one photo');
  const keys = await processAndStore(req.files, userId);
  const foundAt = toInstant(v.date, v.time);
  const item = await db.foundItem.create({
    data: {
      user_id: userId,
      name: v.name,
      category: v.category,
      colors: v.colors,
      brand: v.brand ?? null,
      public_description: v.public_description,
      private_details: encrypt(v.private_details),
      location_id: v.location_id,
      found_at: foundAt,
      photo_keys: keys,
      in_possession: v.in_possession === 'yes',
      handover_preference: v.handover_preference ?? null,
      custody_deadline: new Date(foundAt.getTime() + 7 * DAY), // spec: found_at + 7 days, stored at creation
    },
    include,
  });
  if (!req.user.roles.includes('FINDER'))
    await db.user.update({
      where: { id: userId },
      data: { roles: { push: 'FINDER' } },
    });
  await audit({
    req,
    action: 'FOUND_ITEM_CREATED',
    entityType: 'FoundItem',
    entityId: item.id,
    newValue: { name: item.name, category: item.category },
  });
  await enqueueFoundItem(item.id);
  res.status(201).json(ownFoundItem(item));
}

export async function patchFound(req, res) {
  const v = req.valid;
  const item = await db.foundItem.findUnique({ where: { id: req.params.id } });
  if (!item || item.user_id !== req.user.id) throw httpError(404, 'Report not found');
  if (item.status !== 'ACTIVE') throw httpError(409, 'Only active reports can be edited');
  const data = { ...v };
  if (data.private_details) data.private_details = encrypt(data.private_details);
  if (!Object.keys(data).length) throw httpError(400, 'Nothing to update');
  const updated = await db.foundItem.update({
    where: { id: item.id },
    data,
    include,
  });
  await audit({
    req,
    action: 'FOUND_ITEM_UPDATED',
    entityType: 'FoundItem',
    entityId: item.id,
    newValue: { fields: Object.keys(v).filter((k) => k !== 'private_details') },
  });
  if (v.name || v.public_description || v.brand) await enqueueFoundItem(item.id);
  res.json(ownFoundItem(updated));
}

export async function extension(req, res) {
  const item = await db.foundItem.findUnique({ where: { id: req.params.id } });
  if (!item) throw httpError(404, 'Report not found');
  await requestExtension({ item, user: req.user, req });
  res.json({ ok: true, extension_status: 'REQUESTED' });
}

export async function reportListing(req, res) {
  const item = await db.foundItem.findUnique({ where: { id: req.params.id } });
  if (!item) throw httpError(404, 'Listing not found');
  if (item.user_id === req.user.id) throw httpError(409, "You can't report your own listing");
  const reason = req.valid?.reason ?? 'Reported by a user';
  await db.foundItem.update({
    where: { id: item.id },
    data: { is_flagged: true, flagged_reason: reason },
  });
  await audit({
    req,
    action: 'LISTING_REPORTED',
    entityType: 'FoundItem',
    entityId: item.id,
    newValue: { reason },
  });
  await notifyAdmins({
    type: 'LISTING_FLAGGED',
    title: 'Suspicious listing reported',
    body: `"${item.name}" was reported.`,
    link: '/admin',
  });
  res.json({ ok: true });
}

export async function locations(_req, res) {
  res.json(
    await db.campusLocation.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, zone: true },
    }),
  );
}
