import { db } from '../lib/db.js';
import { audit } from '../services/audit.service.js';
import { processAndStore, deleteFiles, CLAIM_EVIDENCE_BUCKET } from '../services/uploads.service.js';
import { transitionClaim, confirmHandover, OPEN_STATUSES, CLAIMABLE_ITEM_STATUSES, MAX_ACTIVE_CLAIMS } from '../services/claims.service.js';
import { questionsForFoundItem } from '../services/verification.service.js';
import { encrypt } from '../utils/crypto.js';
import { participantClaim } from '../utils/serializers.js';
import { httpError } from '../middleware/errorHandler.js';

async function ownClaim(req) {
  const claim = await db.ownershipClaim.findUnique({
    where: { id: req.params.claimId },
  });
  if (!claim || claim.claimant_id !== req.user.id) throw httpError(404, 'Claim not found');
  return claim;
}

export async function listMine(req, res) {
  const claims = await db.ownershipClaim.findMany({
    where: {
      OR: [{ claimant_id: req.user.id }, { found_item: { user_id: req.user.id }, status: { not: 'PENDING' } }],
    },
    include: { found_item: { select: { name: true, user_id: true } } },
    orderBy: { created_at: 'desc' },
  });
  res.json(
    claims.map((c) => {
      const s = participantClaim(c, req.user.id);
      return s.role === 'FINDER' ? { ...s, item: `${s.item} (claim on your found item)` } : s; // finders confirm handovers from the same page
    }),
  );
}

/** Step 1: start (or resume) a claim. */
export async function create(req, res) {
  const itemId = req.valid.found_item_id,
    userId = req.user.id;
  const item = await db.foundItem.findUnique({ where: { id: itemId } });
  if (!item || !CLAIMABLE_ITEM_STATUSES.includes(item.status)) throw httpError(404, 'This item is not available to claim');
  if (item.user_id === userId) throw httpError(403, "You can't claim an item you found yourself");

  const existing = await db.ownershipClaim.findUnique({
    where: {
      found_item_id_claimant_id: { found_item_id: itemId, claimant_id: userId },
    },
  });
  if (existing) {
    if (existing.status === 'PENDING' && !existing.answers_submitted_at) return res.json({ id: existing.id, resumed: true });
    throw httpError(409, 'You have already submitted a claim for this item.');
  }
  const active = await db.ownershipClaim.count({
    where: { claimant_id: userId, status: { in: OPEN_STATUSES } },
  });
  if (active >= MAX_ACTIVE_CLAIMS)
    throw httpError(409, `You already have ${MAX_ACTIVE_CLAIMS} active claims. Wait for a decision before claiming more.`);

  const claim = await db.ownershipClaim.create({
    data: { found_item_id: itemId, claimant_id: userId },
  });
  await audit({
    req,
    action: 'CLAIM_STARTED',
    entityType: 'OwnershipClaim',
    entityId: claim.id,
    claimId: claim.id,
    newValue: { found_item_id: itemId },
  });
  res.status(201).json({ id: claim.id });
}

/** Step 2: questions are generated server-side from the item; neither the private note nor any answer is ever sent. */
export async function questions(req, res) {
  const claim = await ownClaim(req);
  if (claim.status !== 'PENDING' || claim.answers_submitted_at)
    throw httpError(409, 'Your answers were already submitted. A second attempt needs an admin.');
  res.json(await questionsForFoundItem(claim.found_item_id));
}

/** Steps 2-3: one attempt at the answers, optional evidence, then the claim goes to admin review. */
export async function submit(req, res) {
  const claim = await ownClaim(req);
  if (claim.status !== 'PENDING' || claim.answers_submitted_at)
    throw httpError(409, 'Your answers were already submitted. A second attempt needs an admin.');
  const qs = await questionsForFoundItem(claim.found_item_id);
  const answers = req.valid.answers;
  if (answers.length !== qs.length) throw httpError(400, `Please answer all ${qs.length} questions`);

  const evidenceKeys = await processAndStore(req.files, req.user.id, {
    allowPdf: true,
  });
  try {
    const stored = {
      submitted_at: new Date().toISOString(),
      qa: qs.map((q, i) => ({ question: q, answer: encrypt(answers[i]) })),
    };
    await transitionClaim({
      claimId: claim.id,
      to: 'UNDER_REVIEW',
      actor: req.user,
      req,
      data: {
        verification_answers: stored,
        answers_submitted_at: new Date(),
        evidence_keys: evidenceKeys,
      },
    });
  } catch (err) {
    await deleteFiles(evidenceKeys, CLAIM_EVIDENCE_BUCKET);
    throw err;
  }
  if (evidenceKeys.length)
    await audit({
      req,
      action: 'EVIDENCE_UPLOADED',
      entityType: 'OwnershipClaim',
      entityId: claim.id,
      claimId: claim.id,
      newValue: { files: evidenceKeys.length },
    });
  res.json({ ok: true, status: 'UNDER_REVIEW' });
}

export async function confirm(req, res) {
  res.json({
    ok: true,
    ...(await confirmHandover({
      claimId: req.params.claimId,
      user: req.user,
      req,
    })),
  });
}
