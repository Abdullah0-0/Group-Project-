import { db } from '../lib/db.js';
import { audit } from './audit.service.js';
import { notify, notifyAdmins, adminIds } from './notifications.service.js';

const HOUR = 3_600_000;

/** What should happen to an item whose deadline has passed? Pure, so the spec table is unit-testable. */
export function deadlineAction(itemStatus, claimStatuses = []) {
  if (claimStatuses.includes('APPROVED')) return 'EXTEND_AND_ALERT'; // approved, handover pending
  if (claimStatuses.some((s) => ['PENDING', 'UNDER_REVIEW', 'DISPUTED'].includes(s)) || itemStatus === 'PENDING_CLAIM')
    return 'FLAG_FOR_ADMIN';
  if (itemStatus === 'ACTIVE') return 'TRANSFER';
  return 'NONE'; // RETURNED etc: already done
}

/** Finds expired items and applies deadlineAction. Idempotent: running it twice changes nothing the second time. */
export async function processExpiredItems({ now = new Date(), client = db } = {}) {
  const items = await client.foundItem.findMany({
    where: {
      custody_deadline: { lte: now },
      status: { in: ['ACTIVE', 'PENDING_CLAIM'] },
    },
    include: { claims: { select: { status: true } } },
  });
  const summary = {
    checked: items.length,
    transferred: 0,
    flagged: 0,
    extended: 0,
    skipped: 0,
    failed: 0,
  };
  const admins = await adminIds();

  for (const item of items) {
    try {
      const action = deadlineAction(
        item.status,
        item.claims.map((c) => c.status),
      );
      if (action === 'TRANSFER') {
        const done = await client.$transaction(async (tx) => {
          // Idempotency guard: found_item_id is UNIQUE, so a second insert for the same item is skipped (ON CONFLICT DO NOTHING).
          const ins = await tx.administrationCustody.createMany({
            data: [
              {
                found_item_id: item.id,
                custody_notes: 'Auto-transferred at deadline',
                status: 'HELD',
              },
            ],
            skipDuplicates: true,
          });
          if (ins.count === 0) return false;
          await tx.foundItem.updateMany({
            where: { id: item.id, status: 'ACTIVE' },
            data: { status: 'TRANSFERRED_TO_ADMIN' },
          });
          return true;
        });
        if (!done) {
          console.warn(`[custody] ${item.id} already has a custody record, skipping`);
          summary.skipped++;
          continue;
        }
        await audit({
          actorId: null,
          action: 'ITEM_AUTO_TRANSFERRED',
          entityType: 'FoundItem',
          entityId: item.id,
          oldValue: { status: 'ACTIVE' },
          newValue: { status: 'TRANSFERRED_TO_ADMIN' },
        });
        await notify(item.user_id, {
          type: 'ITEM_TRANSFERRED',
          title: 'Your found item went to the admin office',
          body: `The 7-day period ended, so "${item.name}" is now held by the admin office.`,
          link: '/finder',
        });
        for (const id of admins)
          await notify(id, {
            type: 'ITEM_TRANSFERRED',
            title: 'New item in custody',
            body: `"${item.name}" needs custody processing.`,
            link: '/admin',
          });
        summary.transferred++;
      } else if (action === 'FLAG_FOR_ADMIN') {
        await client.foundItem.update({
          where: { id: item.id },
          data: { status: 'PENDING_ADMIN_DECISION' },
        });
        await audit({
          actorId: null,
          action: 'ITEM_FLAGGED_PENDING_ADMIN_DECISION',
          entityType: 'FoundItem',
          entityId: item.id,
          oldValue: { status: item.status },
          newValue: { status: 'PENDING_ADMIN_DECISION' },
        });
        for (const id of admins)
          await notify(id, {
            type: 'ITEM_NEEDS_DECISION',
            title: 'Deadline passed with an open claim',
            body: `"${item.name}" reached its deadline while a claim is open. Not auto-transferred.`,
            link: '/admin',
          });
        summary.flagged++;
      } else if (action === 'EXTEND_AND_ALERT') {
        const next = new Date(now.getTime() + 48 * HOUR);
        await client.foundItem.update({
          where: { id: item.id },
          data: { custody_deadline: next },
        });
        await audit({
          actorId: null,
          action: 'DEADLINE_EXTENDED_PENDING_HANDOVER',
          entityType: 'FoundItem',
          entityId: item.id,
          newValue: { custody_deadline: next },
        });
        for (const id of admins)
          await notify(id, {
            type: 'HANDOVER_PENDING',
            title: 'Approved handover not completed',
            body: `"${item.name}" passed its deadline with an approved claim. Deadline extended 48h.`,
            link: '/admin',
          });
        summary.extended++;
      } else summary.skipped++;
    } catch (err) {
      summary.failed++;
      console.error(`[custody] failed on ${item.id}:`, err);
      await audit({
        actorId: null,
        action: 'CUSTODY_ITEM_FAILED',
        entityType: 'FoundItem',
        entityId: item.id,
        newValue: { error: err.message },
      });
    }
  }
  return summary;
}

/** One 48h warning per item. */
export async function warnApproachingDeadlines({ now = new Date(), client = db } = {}) {
  const items = await client.foundItem.findMany({
    where: {
      status: 'ACTIVE',
      deadline_warning_sent_at: null,
      custody_deadline: { gt: now, lte: new Date(now.getTime() + 48 * HOUR) },
    },
  });
  for (const item of items) {
    await notify(item.user_id, {
      type: 'DEADLINE_WARNING',
      title: 'Deadline in under 48 hours',
      body: `"${item.name}" will move to the admin office soon. You can request a 48-hour extension.`,
      link: '/finder',
    });
    await client.foundItem.update({
      where: { id: item.id },
      data: { deadline_warning_sent_at: now },
    });
  }
  return items.length;
}

/** Approved but not handed over within 48 hours -> alert admins once. */
export async function alertStaleHandovers({ now = new Date(), client = db } = {}) {
  const stale = await client.ownershipClaim.findMany({
    where: {
      status: 'APPROVED',
      handover_alert_sent_at: null,
      reviewed_at: { lte: new Date(now.getTime() - 48 * HOUR) },
    },
    include: { found_item: { select: { name: true } } },
  });
  for (const c of stale) {
    await notifyAdmins({
      type: 'HANDOVER_OVERDUE',
      title: 'Handover not confirmed',
      body: `The approved claim on "${c.found_item.name}" has had no handover confirmation for 48 hours.`,
      link: '/admin',
    });
    await client.ownershipClaim.update({
      where: { id: c.id },
      data: { handover_alert_sent_at: now },
    });
  }
  return stale.length;
}

export async function requestExtension({ item, user, req }) {
  if (item.user_id !== user.id) {
    const e = new Error('Only the finder can request an extension');
    e.status = 403;
    throw e;
  }
  if (item.status !== 'ACTIVE') {
    const e = new Error('Extensions are only available while the item is active');
    e.status = 409;
    throw e;
  }
  if (item.custody_deadline <= new Date()) {
    const e = new Error('The deadline has already passed');
    e.status = 409;
    throw e;
  }
  if (item.extension_status !== 'NONE') {
    const e = new Error('You have already used your one extension request');
    e.status = 409;
    throw e;
  }
  await db.foundItem.update({
    where: { id: item.id },
    data: { extension_status: 'REQUESTED' },
  });
  await audit({
    req,
    action: 'EXTENSION_REQUESTED',
    entityType: 'FoundItem',
    entityId: item.id,
  });
  await notifyAdmins({
    type: 'EXTENSION_REQUESTED',
    title: 'Extension requested',
    body: `The finder of "${item.name}" asked for a 48-hour extension.`,
    link: '/admin',
  });
}

export async function decideExtension({ itemId, approve, admin, req }) {
  const item = await db.foundItem.findUnique({ where: { id: itemId } });
  if (!item || item.extension_status !== 'REQUESTED') {
    const e = new Error('No pending extension request for this item');
    e.status = 409;
    throw e;
  }
  const data = approve
    ? {
        extension_status: 'APPROVED',
        custody_deadline: new Date(item.custody_deadline.getTime() + 48 * HOUR),
        deadline_warning_sent_at: null,
      }
    : { extension_status: 'DENIED' };
  const updated = await db.foundItem.update({ where: { id: itemId }, data });
  await audit({
    req,
    actorId: admin.id,
    action: approve ? 'EXTENSION_APPROVED' : 'EXTENSION_DENIED',
    entityType: 'FoundItem',
    entityId: itemId,
    oldValue: { custody_deadline: item.custody_deadline },
    newValue: { custody_deadline: updated.custody_deadline },
  });
  await notify(item.user_id, {
    type: approve ? 'EXTENSION_APPROVED' : 'EXTENSION_DENIED',
    title: approve ? 'Extension approved' : 'Extension declined',
    body: approve ? `"${item.name}" now has 48 more hours.` : `Your extension request for "${item.name}" was declined.`,
    link: '/finder',
  });
  return updated;
}
