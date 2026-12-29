import { db } from '../lib/db.js';
import { audit } from '../services/audit.service.js';
import { anonymizeLostItems, anonymizeFoundItems, anonymizeClaims } from '../services/privacy.service.js';
import { notify } from '../services/notifications.service.js';

const DAY = 86_400_000;

/** Retention schedule from spec section 16. Safe to run repeatedly. */
export async function runRetentionJob(now = new Date()) {
  const ago = (d) => new Date(now.getTime() - d * DAY);
  const out = {};

  // active reports older than 90 days: auto-close and prompt the owner to renew
  const expiring = await db.lostItem.findMany({
    where: { status: 'ACTIVE', expires_at: { lte: now } },
    select: { id: true, user_id: true, name: true },
  });
  for (const l of expiring) {
    await db.lostItem.update({
      where: { id: l.id },
      data: { status: 'CLOSED' },
    });
    await notify(l.user_id, {
      type: 'REPORT_EXPIRED',
      title: 'Your lost report expired',
      body: `"${l.name}" was closed after 90 days. You can submit a new report if you are still looking.`,
      link: '/my-reports',
    });
  }
  out.autoClosed = expiring.length;

  out.lostAnonymized = await anonymizeLostItems({
    status: { in: ['CLOSED', 'RECOVERED'] },
    updated_at: { lte: ago(90) },
  });
  out.claimsAnonymized = await anonymizeClaims({
    status: 'COMPLETED',
    handover_confirmed_at: { lte: ago(180) },
  });
  out.foundAnonymized =
    (await anonymizeFoundItems({
      status: 'TRANSFERRED_TO_ADMIN',
      custody_record: { transferred_at: { lte: ago(365) } },
    })) +
    (await anonymizeFoundItems({
      status: 'RETURNED',
      updated_at: { lte: ago(180) },
    }));
  out.auditDeleted = (
    await db.auditLog.deleteMany({
      where: {
        created_at: {
          lte: new Date(now.getFullYear() - 2, now.getMonth(), now.getDate()),
        },
      },
    })
  ).count;

  await audit({
    actorId: null,
    action: 'JOB_RUN',
    entityType: 'Job',
    entityId: 'ANONYMIZE_EXPIRED',
    newValue: out,
  });
  console.log('[job] ANONYMIZE_EXPIRED', JSON.stringify(out));
  return out;
}
