import { db } from '../lib/db.js';
import { audit } from '../services/audit.service.js';
import { notify, notifyAdmins } from '../services/notifications.service.js';
import { serializeMessage } from '../utils/serializers.js';
import { httpError } from '../middleware/errorHandler.js';

const LOCKED = ['REJECTED', 'COMPLETED'];
const OPEN_FOR_MESSAGES = ['UNDER_REVIEW', 'APPROVED', 'DISPUTED'];

async function thread(req, { writable = false } = {}) {
  const claim = await db.ownershipClaim.findUnique({
    where: { id: req.params.claimId },
    include: { found_item: { select: { user_id: true, name: true } } },
  });
  if (!claim) throw httpError(403, 'You are not part of this claim');
  const participant = claim.claimant_id === req.user.id || claim.found_item.user_id === req.user.id;
  const admin = req.user.roles.includes('ADMIN');
  if (!participant && !(admin && !writable)) throw httpError(403, 'You are not part of this claim'); // admins read all threads, but only participants write
  return { claim, participant };
}

export async function list(req, res) {
  const { claim } = await thread(req);
  const messages = OPEN_FOR_MESSAGES.concat(LOCKED).includes(claim.status)
    ? await db.message.findMany({
        where: { claim_id: claim.id },
        orderBy: { sent_at: 'asc' },
        take: 500,
      })
    : [];
  res.json({
    locked: LOCKED.includes(claim.status),
    messages: messages.map(serializeMessage),
    me: req.user.id,
  });
}

export async function send(req, res) {
  const { claim } = await thread(req, { writable: true });
  if (LOCKED.includes(claim.status)) throw httpError(409, 'This thread is closed because the claim is resolved');
  if (!OPEN_FOR_MESSAGES.includes(claim.status)) throw httpError(409, 'Messaging opens once your claim is under review');
  if (claim.message_blocked_user === req.user.id) throw httpError(403, 'You can no longer send messages in this thread');
  const msg = await db.message.create({
    data: { claim_id: claim.id, sender_id: req.user.id, body: req.valid.body },
  });
  const other = req.user.id === claim.claimant_id ? claim.found_item.user_id : claim.claimant_id;
  await notify(other, {
    type: 'NEW_MESSAGE',
    title: 'New message',
    body: `${req.user.name} sent a message about "${claim.found_item.name}".`,
    link: `/claims/${claim.id}/messages`,
  });
  res.status(201).json(serializeMessage(msg));
}

export async function report(req, res) {
  const { claim } = await thread(req, { writable: true });
  const messageId = req.valid.message_id;
  if (!messageId) throw httpError(400, 'message_id is required');
  const msg = await db.message.findFirst({
    where: { id: messageId, claim_id: claim.id },
  });
  if (!msg) throw httpError(404, 'Message not found');
  await db.message.update({
    where: { id: msg.id },
    data: {
      is_flagged: true,
      flagged_reason: req.valid.reason ?? 'Reported by a participant',
    },
  });
  await audit({
    req,
    action: 'MESSAGE_REPORTED',
    entityType: 'Message',
    entityId: msg.id,
    claimId: claim.id,
  });
  await notifyAdmins({
    type: 'MESSAGE_FLAGGED',
    title: 'Message reported',
    body: `A message in a claim thread was reported.`,
    link: '/admin',
  });
  res.json({ ok: true });
}

export async function block(req, res) {
  const { claim } = await thread(req, { writable: true });
  if (claim.message_blocked_user) throw httpError(409, 'Messaging is already blocked in this thread');
  const other = req.user.id === claim.claimant_id ? claim.found_item.user_id : claim.claimant_id;
  await db.ownershipClaim.update({
    where: { id: claim.id },
    data: { message_blocked_user: other },
  });
  await audit({
    req,
    action: 'MESSAGES_BLOCKED',
    entityType: 'OwnershipClaim',
    entityId: claim.id,
    claimId: claim.id,
    newValue: { blocked_user: other },
  });
  await notifyAdmins({
    type: 'THREAD_BLOCKED',
    title: 'A participant blocked messages',
    body: 'A participant blocked further messages in a claim thread.',
    link: '/admin',
  });
  res.json({ ok: true });
}
