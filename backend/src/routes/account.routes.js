import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { wrapAll } from '../utils/wrap.js';
import * as a from '../controllers/account.controller.js';

const r = Router();
r.delete('/', requireAuth, wrapAll(a).remove);
export default r;
