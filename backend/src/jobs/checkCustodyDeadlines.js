import { processExpiredItems, warnApproachingDeadlines, alertStaleHandovers } from '../services/custody.service.js';
import { audit } from '../services/audit.service.js';

/** Every run is logged to the audit log; failures are logged then re-thrown so BullMQ retries. */
export async function runCustodyJob({ req = null } = {}) {
  const started = Date.now();
  try {
    const expired = await processExpiredItems();
    const warned = await warnApproachingDeadlines();
    const staleHandovers = await alertStaleHandovers();
    const summary = {
      ...expired,
      warned,
      staleHandovers,
      ms: Date.now() - started,
    };
    console.log('[job] CHECK_CUSTODY_DEADLINES', JSON.stringify(summary));
    await audit({
      req,
      actorId: req?.user?.id ?? null,
      action: 'JOB_RUN',
      entityType: 'Job',
      entityId: 'CHECK_CUSTODY_DEADLINES',
      newValue: summary,
    });
    return summary;
  } catch (err) {
    console.error('[job] CHECK_CUSTODY_DEADLINES failed:', err);
    await audit({
      req,
      actorId: req?.user?.id ?? null,
      action: 'JOB_FAILED',
      entityType: 'Job',
      entityId: 'CHECK_CUSTODY_DEADLINES',
      newValue: { error: err.message },
    });
    throw err;
  }
}
