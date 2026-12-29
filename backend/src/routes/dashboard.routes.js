import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { wrapAll } from '../utils/wrap.js';
import * as d from '../controllers/dashboard.controller.js';

const c = wrapAll(d);
const r = Router();
r.use(requireAuth);
r.get('/student', requireRole('STUDENT_STAFF'), c.student);
r.get('/finder', requireRole('FINDER', 'ADMIN'), c.finder);
r.get('/admin', requireRole('ADMIN'), c.admin);
export default r;
