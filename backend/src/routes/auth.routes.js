import { Router } from 'express';
import { me, logout } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';

const r = Router();
r.get('/me', requireAuth, me);
r.post('/logout', logout);
export default r;
