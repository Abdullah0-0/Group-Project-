import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { decisionSchema, userPatchSchema } from '../utils/schemas.js';
import { wrapAll } from '../utils/wrap.js';
import * as a from '../controllers/admin.controller.js';

const c = wrapAll(a);
const r = Router();
r.use(requireAuth, requireAdmin); // one gate for everything under /api/v1/admin
r.get('/users', c.listUsers);
r.patch('/users/:userId', validate(userPatchSchema), c.patchUser);
r.get('/claims', c.listClaims);
r.get('/claims/:claimId', c.reviewClaim);
r.post('/claims/:claimId/decision', validate(decisionSchema), c.decide);
r.get('/audit', c.listAudit);
r.get('/custody', c.listCustody);
r.patch('/custody/:custodyId', c.patchCustody);
r.get('/extensions', c.listExtensions);
r.post('/extensions/:itemId', c.decideExtensionRoute);
r.get('/flagged', c.listFlagged);
r.post('/flagged/:kind/:id/dismiss', c.dismissFlag);
r.post('/jobs/custody', c.runCustody);
r.get('/export', c.exportReport);
export default r;
