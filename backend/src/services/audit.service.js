import { db } from '../lib/db.js';

/** Writes one audit row. Never throws: an audit failure must not break the user's request (it is logged loudly instead). */
export async function audit({ req, actorId, action, entityType, entityId, oldValue, newValue, claimId, client = db }) {
  try {
    await client.auditLog.create({
      data: {
        actor_id: actorId ?? req?.user?.id ?? null,
        action,
        entity_type: entityType,
        entity_id: String(entityId),
        old_value: oldValue ?? undefined,
        new_value: newValue ?? undefined,
        claim_id: claimId ?? null,
        ip_address: req?.ip ?? null,
        user_agent: req?.get?.('user-agent')?.slice(0, 300) ?? null,
      },
    });
  } catch (err) {
    console.error('[audit] FAILED to record', action, entityType, entityId, err.message);
  }
}
