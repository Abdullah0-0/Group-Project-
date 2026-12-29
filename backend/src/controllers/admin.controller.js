import { db } from '../lib/db.js';
import { audit } from '../services/audit.service.js';
import { transitionClaim } from '../services/claims.service.js';
import { decideExtension } from '../services/custody.service.js';
import { questionsForFoundItem } from '../services/verification.service.js';
import { fileIdFor } from '../services/uploads.service.js';
import { tryDecrypt } from '../utils/crypto.js';
import { toCsv } from '../utils/csv.js';
import { httpError } from '../middleware/errorHandler.js';
import { runCustodyJob } from '../jobs/checkCustodyDeadlines.js';

// ---- users ----
export async function listUsers(_req, res) {
  res.json(
    await db.user.findMany({
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        roles: true,
        is_active: true,
        is_super_admin: true,
        created_at: true,
      },
    }),
  );
}

export async function patchUser(req, res) {
  const v = req.valid;
  const target = await db.user.findUnique({ where: { id: req.params.userId } });
  if (!target) throw httpError(404, 'User not found');
  if (target.is_super_admin) throw httpError(403, 'The super-admin account cannot be changed');
  const data = {};

  if (v.roles) {
    const touchesAdmin = v.roles.includes('ADMIN') || target.roles.includes('ADMIN');
    if (touchesAdmin && !req.user.is_super_admin) throw httpError(403, 'Only the super-admin can assign or remove the ADMIN role');
    if (v.roles.includes('ADMIN')) {
      const enforceDomain = process.env.ENFORCE_UNIVERSITY_DOMAIN === 'true';
      if (enforceDomain) {
        const domain = (process.env.ALLOWED_DOMAIN || '').toLowerCase();
        if (!domain || !target.email.toLowerCase().endsWith(`@${domain}`))
          throw httpError(422, 'Admin accounts must use a university email address');
      }
      data.roles = ['ADMIN']; // ADMIN is a separate elevation: never combined with other roles
    } else data.roles = [...new Set(['STUDENT_STAFF', ...v.roles])];
  }
  if (typeof v.is_active === 'boolean') {
    if (target.id === req.user.id) throw httpError(409, "You can't deactivate your own account");
    if (target.roles.includes('ADMIN') && !req.user.is_super_admin) throw httpError(403, 'Only the super-admin can deactivate an admin');
    data.is_active = v.is_active;
  }
  if (!Object.keys(data).length) throw httpError(400, 'Nothing to update');
  const updated = await db.user.update({ where: { id: target.id }, data });
  await audit({
    req,
    action: 'USER_UPDATED',
    entityType: 'User',
    entityId: target.id,
    oldValue: { roles: target.roles, is_active: target.is_active },
    newValue: { roles: updated.roles, is_active: updated.is_active },
  });
  res.json({
    ok: true,
    id: updated.id,
    roles: updated.roles,
    is_active: updated.is_active,
  });
}

// ---- claims ----
export async function listClaims(req, res) {
  const rows = await db.ownershipClaim.findMany({
    where: req.query.status ? { status: String(req.query.status) } : {},
    orderBy: { created_at: 'desc' },
    take: 200,
    include: {
      claimant: { select: { id: true, name: true, email: true } },
      found_item: { select: { id: true, name: true, category: true } },
    },
  });
  res.json(
    rows.map((c) => ({
      id: c.id,
      status: c.status,
      created_at: c.created_at,
      answers_submitted_at: c.answers_submitted_at,
      claimant: c.claimant,
      item: c.found_item,
    })),
  );
}

/** The ONLY place decrypted private details and answers leave the server (plus the audit trail of who looked). */
export async function reviewClaim(req, res) {
  const c = await db.ownershipClaim.findUnique({
    where: { id: req.params.claimId },
    include: {
      claimant: {
        select: {
          id: true,
          name: true,
          email: true,
          avatar_url: true,
          created_at: true,
        },
      },
      found_item: {
        include: {
          location: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });
  if (!c) throw httpError(404, 'Claim not found');
  const history = await db.ownershipClaim.findMany({
    where: { claimant_id: c.claimant_id, id: { not: c.id } },
    orderBy: { created_at: 'desc' },
    take: 20,
    select: {
      id: true,
      status: true,
      created_at: true,
      found_item: { select: { name: true } },
    },
  });
  const stored = c.verification_answers?.qa ?? [];
  await audit({
    req,
    action: 'CLAIM_REVIEW_VIEWED',
    entityType: 'OwnershipClaim',
    entityId: c.id,
    claimId: c.id,
  });
  res.json({
    id: c.id,
    status: c.status,
    created_at: c.created_at,
    admin_notes: c.admin_notes,
    handover_code: c.handover_code,
    claimant: c.claimant,
    claimant_history: history.map((h) => ({
      id: h.id,
      status: h.status,
      created_at: h.created_at,
      item: h.found_item.name,
    })),
    found_item: {
      id: c.found_item.id,
      name: c.found_item.name,
      category: c.found_item.category,
      public_description: c.found_item.public_description,
      location: c.found_item.location?.name,
      found_at: c.found_item.found_at,
      finder: c.found_item.user,
      private_details: tryDecrypt(c.found_item.private_details),
    },
    questions: await questionsForFoundItem(c.found_item_id),
    answers: stored.map((qa) => ({
      question: qa.question,
      answer: tryDecrypt(qa.answer) ?? '[unreadable]',
    })),
    evidence: c.evidence_keys.map((k) => ({ file_id: fileIdFor(k) })), // fetch via GET /files/:id/url
  });
}

export async function decide(req, res) {
  const { decision, notes, reason } = req.valid;
  const updated = await transitionClaim({
    claimId: req.params.claimId,
    to: decision,
    actor: req.user,
    req,
    data: notes ? { admin_notes: notes } : {},
    reason,
  });
  res.json({
    id: updated.id,
    status: updated.status,
    handover_code: updated.handover_code,
  });
}

// ---- audit / custody / extensions / flags ----
export async function listAudit(req, res) {
  const { entity_type, entity_id, actor_id, cursor } = req.query;
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const where = {
    ...(entity_type && { entity_type: String(entity_type) }),
    ...(entity_id && { entity_id: String(entity_id) }),
    ...(actor_id && { actor_id: String(actor_id) }),
  };
  const rows = await db.auditLog.findMany({
    where,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor && { cursor: { id: String(cursor) }, skip: 1 }),
    include: { actor: { select: { name: true, email: true } } },
  });
  const page = rows.slice(0, limit);
  res.json({
    items: page,
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
  });
}

export async function listCustody(_req, res) {
  const rows = await db.administrationCustody.findMany({
    orderBy: { transferred_at: 'desc' },
    include: {
      found_item: {
        select: {
          id: true,
          name: true,
          category: true,
          status: true,
          reference_code: true,
        },
      },
    },
  });
  res.json(rows);
}
export async function patchCustody(req, res) {
  const { status, custody_location, custody_notes } = req.body ?? {};
  if (status && !['HELD', 'CLAIMED', 'DISPOSED', 'RETURNED'].includes(status)) throw httpError(400, 'Invalid custody status');
  const before = await db.administrationCustody.findUnique({
    where: { id: req.params.custodyId },
  });
  if (!before) throw httpError(404, 'Custody record not found');
  const updated = await db.administrationCustody.update({
    where: { id: before.id },
    data: {
      ...(status && { status }),
      ...(custody_location && {
        custody_location: String(custody_location).slice(0, 200),
      }),
      ...(custody_notes && {
        custody_notes: String(custody_notes).slice(0, 1000),
      }),
      received_by: req.user.id,
    },
  });
  await audit({
    req,
    action: 'CUSTODY_UPDATED',
    entityType: 'AdministrationCustody',
    entityId: before.id,
    oldValue: { status: before.status },
    newValue: { status: updated.status },
  });
  res.json(updated);
}

export async function listExtensions(_req, res) {
  res.json(
    await db.foundItem.findMany({
      where: { extension_status: 'REQUESTED' },
      select: {
        id: true,
        name: true,
        custody_deadline: true,
        user: { select: { name: true, email: true } },
      },
    }),
  );
}
export async function decideExtensionRoute(req, res) {
  if (typeof req.body?.approve !== 'boolean') throw httpError(400, '"approve" must be true or false');
  const u = await decideExtension({
    itemId: req.params.itemId,
    approve: req.body.approve,
    admin: req.user,
    req,
  });
  res.json({
    id: u.id,
    extension_status: u.extension_status,
    custody_deadline: u.custody_deadline,
  });
}

export async function listFlagged(_req, res) {
  const [items, messages] = await Promise.all([
    db.foundItem.findMany({
      where: { is_flagged: true },
      select: { id: true, name: true, flagged_reason: true, user_id: true },
    }),
    db.message.findMany({
      where: { is_flagged: true },
      select: {
        id: true,
        claim_id: true,
        sender_id: true,
        body: true,
        flagged_reason: true,
        sent_at: true,
      },
    }),
  ]);
  res.json({ items, messages });
}
export async function dismissFlag(req, res) {
  const { kind, id } = req.params;
  if (kind === 'item')
    await db.foundItem.update({
      where: { id },
      data: { is_flagged: false, flagged_reason: null },
    });
  else if (kind === 'message')
    await db.message.update({
      where: { id },
      data: { is_flagged: false, flagged_reason: null },
    });
  else throw httpError(400, 'kind must be "item" or "message"');
  await audit({
    req,
    action: 'FLAG_DISMISSED',
    entityType: kind === 'item' ? 'FoundItem' : 'Message',
    entityId: id,
  });
  res.json({ ok: true });
}

export async function runCustody(req, res) {
  const summary = await runCustodyJob({ req });
  res.json({ ok: true, ...summary });
}

// ---- export ----
const EXPORTS = {
  found: () =>
    db.foundItem.findMany({
      select: {
        id: true,
        reference_code: true,
        name: true,
        category: true,
        status: true,
        found_at: true,
        custody_deadline: true,
        created_at: true,
      },
    }),
  lost: () =>
    db.lostItem.findMany({
      select: {
        id: true,
        name: true,
        category: true,
        status: true,
        recovery_method: true,
        lost_at: true,
        created_at: true,
      },
    }),
  claims: () =>
    db.ownershipClaim.findMany({
      select: {
        id: true,
        status: true,
        found_item_id: true,
        claimant_id: true,
        created_at: true,
        reviewed_at: true,
        handover_confirmed_at: true,
      },
    }),
  audit: () =>
    db.auditLog.findMany({
      orderBy: { created_at: 'desc' },
      take: 5000,
      select: {
        id: true,
        created_at: true,
        actor_id: true,
        action: true,
        entity_type: true,
        entity_id: true,
      },
    }),
};
export async function exportReport(req, res) {
  const type = String(req.query.type || 'found');
  if (!EXPORTS[type]) throw httpError(400, `type must be one of: ${Object.keys(EXPORTS).join(', ')}`);
  const rows = await EXPORTS[type]();
  await audit({
    req,
    action: 'REPORT_EXPORTED',
    entityType: 'Report',
    entityId: type,
    newValue: { rows: rows.length },
  });
  if (req.query.format === 'json') return res.json(rows);
  res
    .set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
    })
    .send(toCsv(rows));
}
