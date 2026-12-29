import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { fileLimiter } from '../middleware/rateLimit.js';
import { wrapAll } from '../utils/wrap.js';
import * as f from '../controllers/files.controller.js';

const r = Router();
r.get('/:fileId/url', requireAuth, fileLimiter(), wrapAll(f).signedUrl);
export default r;
