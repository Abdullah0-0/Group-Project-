import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { evidenceUpload } from '../middleware/upload.js';
import { claimLimiter, messageLimiter } from '../middleware/rateLimit.js';
import { claimCreateSchema, claimSubmitSchema, messageSchema, reportSchema } from '../utils/schemas.js';
import { wrapAll } from '../utils/wrap.js';
import * as claims from '../controllers/claims.controller.js';
import * as messages from '../controllers/messages.controller.js';

const c = wrapAll(claims),
  m = wrapAll(messages);
const r = Router();
r.use(requireAuth);
const student = requireRole('STUDENT_STAFF');
const party = requireRole('STUDENT_STAFF', 'FINDER', 'ADMIN');

r.get('/mine', requireRole('STUDENT_STAFF', 'FINDER'), c.listMine);
r.post('/', student, claimLimiter(), validate(claimCreateSchema), c.create);
r.get('/:claimId/questions', student, c.questions);
r.post('/:claimId/submit', student, evidenceUpload('evidence'), validate(claimSubmitSchema), c.submit);
r.post('/:claimId/confirm-handover', party, c.confirm);

r.get('/:claimId/messages', party, m.list);
r.post('/:claimId/messages', requireRole('STUDENT_STAFF', 'FINDER'), messageLimiter(), validate(messageSchema), m.send);
r.post('/:claimId/messages/report', requireRole('STUDENT_STAFF', 'FINDER'), validate(reportSchema), m.report);
r.post('/:claimId/messages/block', requireRole('STUDENT_STAFF', 'FINDER'), m.block);
export default r;
