import { randomBytes } from 'node:crypto';
import { db } from '../lib/db.js';
import { audit } from './audit.service.js';
import { notify, notifyMany, notifyAdmins } from './notifications.service.js';
import { httpError } from '../middleware/errorHandler.js';

// PENDING -> UNDER_REVIEW -> APPROVED -> COMPLETED ; UNDER_REVIEW -> REJECTED ; UNDER_REVIEW -> DISPUTED -> APPROVED | REJECTED
export const TRANSITIONS = {
  PENDING: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'DISPUTED'],
  DISPUTED: ['APPROVED', 'REJECTED'],
  APPROVED: ['COMPLETED'],
  REJECTED: [],
  COMPLETED: [],
};
export const canTransition = (from, to) => TRANSITIONS[from]?.includes(to) ?? false;
export const OPEN_STATUSES = ['PENDING', 'UNDER_REVIEW', 'APPROVED', 'DISPUTED'];
export const CLAIMABLE_ITEM_STATUSES = ['ACTIVE', 'PENDING_CLAIM', 'PENDING_ADMIN_DECISION', 'TRANSFERRED_TO_ADMIN'];
export const MAX_ACTIVE_CLAIMS = 3;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const newHandoverCode = () => 'HX-' + Array.from(randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join('');

/** Where should the handover happen? Admin office when the item is in custody or the finder prefers it. */
export async function proposeHandoverLocation(item, client = db) {
  const adminOffice = await client.campusLocation.findFirst({
    where: {
      OR: [{ zone: { equals: 'Admin', mode: 'insensitive' } }, { name: { contains: 'admin', mode: 'insensitive' } }],
    },
  });
  const useAdmin =
    ['ADMIN_OFFICE', 'DROP_BOX'].includes(item.handover_preference) ||
    item.status === 'TRANSFERRED_TO_ADMIN' ||
    item.in_possession === false;
  if (useAdmin && adminOffice) return adminOffice.name;
  return item.location?.name ?? adminOffice?.name ?? 'the admin office';
}

/**
 * The single place a claim changes status. Compare-and-set on the old status, so two admins
 * (or an admin and a job) can never both apply a transition.
 */
export async function transitionClaim({ claimId, to, actor, req, data = {}, reason = null }) {
  const claim = await db.ownershipClaim.findUnique({
    where: { id: claimId },
    include: { found_item: { include: { location: true } } },
  });
  if (!claim) throw httpError(404, 'Claim not found');
  if (!canTransition(claim.status, to)) throw httpError(409, `A claim that is ${claim.status} cannot move to ${to}`);

  const patch = { ...data, status: to };
  if (to === 'APPROVED') {
    patch.handover_code = newHandoverCode();
    patch.handover_location = await proposeHandoverLocation(claim.found_item);
  }
  if (['APPROVED', 'REJECTED', 'DISPUTED'].includes(to)) {
    patch.reviewed_by = actor.id;
    patch.reviewed_at = new Date();
  }
  if (to === 'COMPLETED') patch.handover_confirmed_at = new Date();

  const updated = await db.$transaction(async (tx) => {
    const res = await tx.ownershipClaim.updateMany({
      where: { id: claimId, status: claim.status },
      data: patch,
    });
    if (res.count !== 1) throw httpError(409, 'This claim was just changed by someone else. Refresh and try again.');
    const item = claim.found_item;

    if (to === 'UNDER_REVIEW' && item.status === 'ACTIVE')
      await tx.foundItem.update({
        where: { id: item.id },
        data: { status: 'PENDING_CLAIM' },
      });
    if (to === 'REJECTED') {
      const stillOpen = await tx.ownershipClaim.count({
        where: {
          found_item_id: item.id,
          id: { not: claimId },
          status: { in: OPEN_STATUSES },
        },
      });
      if (!stillOpen && item.status === 'PENDING_CLAIM')
        await tx.foundItem.update({
          where: { id: item.id },
          data: { status: 'ACTIVE' },
        });
    }
    if (to === 'COMPLETED') {
      await tx.foundItem.update({
        where: { id: item.id },
        data: { status: 'RETURNED' },
      });
      await tx.administrationCustody.updateMany({
        where: { found_item_id: item.id },
        data: { status: 'RETURNED' },
      });
      // mark the claimant's best-matching lost report as recovered
      const rec = await tx.recommendation.findFirst({
        where: {
          found_item_id: item.id,
          lost_item: { user_id: claim.claimant_id, status: 'ACTIVE' },
        },
        orderBy: { score: 'desc' },
      });
      if (rec)
        await tx.lostItem.update({
          where: { id: rec.lost_item_id },
          data: {
            status: 'RECOVERED',
            recovery_method: 'RETURNED_VIA_PLATFORM',
          },
        });
      // everyone else who claimed this item is told it has been returned
      await tx.ownershipClaim.updateMany({
        where: {
          found_item_id: item.id,
          id: { not: claimId },
          status: { in: ['PENDING', 'UNDER_REVIEW', 'DISPUTED'] },
        },
        data: {
          status: 'REJECTED',
          admin_notes: 'Item was returned to another claimant',
        },
      });
    }
    return tx.ownershipClaim.findUnique({ where: { id: claimId } });
  });

  await audit({
    req,
    actorId: actor.id,
    action: `CLAIM_${to}`,
    entityType: 'OwnershipClaim',
    entityId: claimId,
    claimId,
    oldValue: { status: claim.status },
    newValue: { status: to, ...(reason && { reason }) },
  });
  await announce(claim, updated, to, reason);
  return updated;
}

async function announce(claim, updated, to, reason) {
  const finderId = claim.found_item.user_id,
    claimantId = claim.claimant_id,
    item = claim.found_item.name;
  const link = `/claims`;
  if (to === 'UNDER_REVIEW') {
    await notify(finderId, {
      type: 'CLAIM_SUBMITTED',
      title: 'Someone claimed your found item',
      body: `A claim was submitted for "${item}". An admin will review it.`,
      link: '/finder',
    });
    await notifyAdmins({
      type: 'CLAIM_UNDER_REVIEW',
      title: 'Claim awaiting review',
      body: `A claim on "${item}" needs review.`,
      link: '/admin',
    });
  } else if (to === 'APPROVED') {
    const body = `The claim on "${item}" was approved. Handover code ${updated.handover_code}; meet at ${updated.handover_location}.`;
    await notifyMany([claimantId, finderId], {
      type: 'CLAIM_APPROVED',
      title: 'Claim approved',
      body,
      link,
    });
  } else if (to === 'REJECTED') {
    await notify(claimantId, {
      type: 'CLAIM_REJECTED',
      title: 'Claim not approved',
      body: `Your claim on "${item}" was not approved.${reason ? ` Reason: ${reason}` : ''}`,
      link,
    });
  } else if (to === 'DISPUTED') {
    await notifyMany([claimantId, finderId], {
      type: 'CLAIM_DISPUTED',
      title: 'Claim under dispute',
      body: `The claim on "${item}" needs more checks. An admin will contact you.`,
      link,
    });
    await notifyAdmins({
      type: 'CLAIM_DISPUTED',
      title: 'Claim disputed',
      body: `A claim on "${item}" was marked disputed.`,
      link: '/admin',
    });
  } else if (to === 'COMPLETED') {
    await notifyMany([claimantId, finderId], {
      type: 'HANDOVER_CONFIRMED',
      title: 'Handover confirmed',
      body: `"${item}" has been handed over. Thank you!`,
      link,
    });
  }
}

/** Both parties confirm in the app; an admin can confirm on behalf of either (completes immediately). */
export async function confirmHandover({ claimId, user, req }) {
  const claim = await db.ownershipClaim.findUnique({
    where: { id: claimId },
    include: { found_item: true },
  });
  if (!claim) throw httpError(404, 'Claim not found');
  const isClaimant = claim.claimant_id === user.id,
    isFinder = claim.found_item.user_id === user.id,
    isAdmin = user.roles.includes('ADMIN');
  if (!isClaimant && !isFinder && !isAdmin) throw httpError(403, 'You are not part of this claim');
  if (claim.status !== 'APPROVED') throw httpError(409, 'The handover can only be confirmed once the claim is approved');

  const now = new Date();
  const data = {};
  if (isAdmin) {
    data.claimant_confirmed_at = claim.claimant_confirmed_at ?? now;
    data.finder_confirmed_at = claim.finder_confirmed_at ?? now;
  } else if (isClaimant) data.claimant_confirmed_at = claim.claimant_confirmed_at ?? now;
  else data.finder_confirmed_at = claim.finder_confirmed_at ?? now;

  const both = (data.claimant_confirmed_at ?? claim.claimant_confirmed_at) && (data.finder_confirmed_at ?? claim.finder_confirmed_at);
  if (!both) {
    await db.ownershipClaim.update({ where: { id: claimId }, data });
    await audit({
      req,
      actorId: user.id,
      action: 'HANDOVER_CONFIRMED_BY_ONE_PARTY',
      entityType: 'OwnershipClaim',
      entityId: claimId,
      claimId,
      newValue: { by: isClaimant ? 'claimant' : 'finder' },
    });
    const other = isClaimant ? claim.found_item.user_id : claim.claimant_id;
    await notify(other, {
      type: 'HANDOVER_CONFIRM_REQUESTED',
      title: 'Please confirm the handover',
      body: `The other party confirmed the handover of "${claim.found_item.name}". Please confirm too.`,
      link: '/claims',
    });
    return { completed: false };
  }
  await db.ownershipClaim.update({ where: { id: claimId }, data });
  await transitionClaim({ claimId, to: 'COMPLETED', actor: user, req });
  return { completed: true };
}
