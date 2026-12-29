import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { notificationPatchSchema } from '../utils/schemas.js';
import { wrapAll } from '../utils/wrap.js';
import { sseLimiter } from '../middleware/sse.js';
import * as n from '../controllers/notifications.controller.js';

const c = wrapAll(n);
const r = Router();
r.use(requireAuth);
r.get('/stream', sseLimiter, c.stream); // before '/:id'
r.get('/', c.list);
r.post('/read-all', c.markAllRead);
r.patch('/:id', validate(notificationPatchSchema), c.markRead);
export default r;
