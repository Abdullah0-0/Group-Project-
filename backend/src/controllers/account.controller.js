import { audit } from '../services/audit.service.js';
import { anonymizeUser } from '../services/privacy.service.js';
import { httpError } from '../middleware/errorHandler.js';

export async function remove(req, res) {
  if (req.user.is_super_admin) throw httpError(403, 'The super-admin account cannot be deleted');
  const id = req.user.id;
  await audit({
    req,
    action: 'ACCOUNT_DELETION_REQUESTED',
    entityType: 'User',
    entityId: id,
  });
  await anonymizeUser(id); // never a hard delete: audit_logs reference the user
  await new Promise((resolve) => req.logout(() => req.session.destroy(resolve)));
  res.clearCookie('clf.sid');
  res.json({ ok: true });
}
