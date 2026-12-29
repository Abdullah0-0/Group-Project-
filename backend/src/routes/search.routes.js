import { Router } from 'express';
import { searchLimiter } from '../middleware/rateLimit.js';
import { wrapAll } from '../utils/wrap.js';
import * as s from '../controllers/search.controller.js';
import * as rec from '../controllers/recommendations.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';

export const searchRouter = Router();
searchRouter.get('/', searchLimiter(), wrapAll(s).search);

export const recommendationsRouter = Router();
recommendationsRouter.get('/', requireAuth, requireRole('STUDENT_STAFF'), wrapAll(rec).list);
export default searchRouter;
