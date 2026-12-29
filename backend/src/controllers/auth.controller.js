import { publicUser } from '../utils/serializers.js';

export const me = (req, res) => res.json(publicUser(req.user));
export const logout = (_req, res) => res.json({ ok: true });
