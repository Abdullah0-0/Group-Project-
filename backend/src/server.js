import './env.js';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import session from 'express-session';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { match } from './match.js';
import { CAMPUS_LOCATIONS, ZONE_BY_LOCATION } from './locations.js';

fs.mkdirSync('uploads', { recursive: true });

const app = express();
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev-change-this-secret-in-env',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 7 * 864e5,
    },
  })
);

const types = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const upload = multer({
  storage: multer.diskStorage({
    destination: 'uploads',
    filename: (req, f, cb) => cb(null, crypto.randomUUID() + types[f.mimetype]),
  }),
  fileFilter: (req, f, cb) => cb(null, f.mimetype in types),
  limits: { fileSize: 5 * 1024 * 1024 },
});
app.use('/api/v1/uploads', express.static('uploads'));

const api = express.Router();
app.use('/api/v1', api);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const formatUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  roles: u.role === 'ADMIN' ? ['ADMIN'] : ['STUDENT_STAFF', 'FINDER'],
});

// ---------- health ----------
api.get('/health', async (req, res) => {
  try {
    const users = await db.user.count();
    const locations = await db.location.count();
    res.json({ backend: 'ok', database: 'sqlite-ok', users, locations });
  } catch (err) {
    res.status(503).json({ backend: 'ok', database: 'error', message: err.message });
  }
});

// ---------- auth ----------
api.post('/auth/register', async (req, res) => {
  const name = req.body.name?.trim();
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!name || name.length < 2) return res.status(400).json({ message: 'Enter your full name (2+ characters)' });
  if (!email || !EMAIL_RE.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });
  if (!password || password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });

  if (await db.user.findUnique({ where: { email } })) {
    return res.status(409).json({ message: 'This email already has an account. Please sign in.' });
  }

  const user = await db.user.create({
    data: { name, email, role: 'STUDENT', password: await bcrypt.hash(password, 10) },
  });
  req.session.userId = user.id;
  res.status(201).json({ ok: true, user: formatUser(user) });
});

api.post('/auth/register-admin', async (req, res) => {
  const configuredCode = process.env.ADMIN_SIGNUP_CODE;
  if (!configuredCode) {
    return res.status(403).json({ message: 'Admin signup is disabled. Set ADMIN_SIGNUP_CODE in backend/.env or run npm run create-admin.' });
  }

  const name = req.body.name?.trim();
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;
  const adminCode = req.body.adminCode?.trim();

  if (!name || name.length < 2) return res.status(400).json({ message: 'Enter your full name (2+ characters)' });
  if (!email || !EMAIL_RE.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });
  if (!password || password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });
  if (!adminCode || adminCode !== configuredCode) {
    return res.status(403).json({ message: 'Invalid admin invite code' });
  }

  if (await db.user.findUnique({ where: { email } })) {
    return res.status(409).json({ message: 'This email already has an account. Please sign in.' });
  }

  const user = await db.user.create({
    data: { name, email, role: 'ADMIN', password: await bcrypt.hash(password, 10) },
  });
  req.session.userId = user.id;
  res.status(201).json({ ok: true, user: formatUser(user) });
});

api.post('/auth/login', async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password || '';
  if (!email || !EMAIL_RE.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });

  const user = await db.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Wrong email or password' });
  }

  req.session.userId = user.id;
  if (req.body.remember === false) {
    req.session.cookie.expires = false;
  } else {
    req.session.cookie.maxAge = 7 * 864e5;
  }
  res.json({ ok: true, user: formatUser(user) });
});

api.post('/auth/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

// everything below needs a logged in user, except health, locations, search, and public item view
api.use(async (req, res, next) => {
  const isPublicItem = req.method === 'GET' && /^\/items\/\d+$/.test(req.path);
  if (req.path === '/health' || req.path === '/locations' || req.path === '/search' || isPublicItem) return next();
  req.user = req.session.userId ? await db.user.findUnique({ where: { id: req.session.userId } }) : null;
  if (!req.user) return res.status(401).json({ message: 'Please sign in' });
  next();
});

api.get('/auth/me', (req, res) => res.json(formatUser(req.user)));

api.delete('/account', async (req, res) => {
  await db.user.delete({ where: { id: req.user.id } });
  req.session.destroy(() => res.json({ ok: true }));
});

api.get('/locations', async (req, res) => {
  res.json(await db.location.findMany({ orderBy: [{ zone: 'asc' }, { name: 'asc' }] }));
});

// ---------- items ----------
const deadline = (i) => new Date(i.created_at.getTime() + 7 * 864e5);
const publicItem = (i) => ({
  id: i.id,
  name: i.name,
  category: i.category,
  location: i.location,
  zone: ZONE_BY_LOCATION[i.location] || 'UoP — Landmarks & Facilities',
  public_description: i.description,
  photo_url: i.photo_url,
  status: i.status,
  found_at: i.date,
  created_at: i.created_at,
});

api.get('/items/:id', async (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next();
  const item = await db.item.findUnique({ where: { id: Number(req.params.id) } });
  if (!item || item.type !== 'FOUND') return res.status(404).json({ message: 'Item not found' });
  res.json(publicItem(item));
});

api.post('/items/:type', upload.any(), async (req, res) => {
  const type = req.params.type === 'lost' ? 'LOST' : 'FOUND';
  const b = req.body;
  const place = await db.location.findUnique({ where: { id: Number(b.location_id) } });
  const rawDescription = (type === 'LOST' ? b.description : b.public_description) || '';
  const detail = b.location_detail?.trim();
  const description = detail
    ? `${rawDescription.trim()}\nExact spot: ${detail}`
    : rawDescription.trim();
  if (!b.name || !b.category || !place || !b.date) {
    return res.status(400).json({ message: 'Fill all required fields' });
  }
  const item = await db.item.create({
    data: {
      type,
      userId: req.user.id,
      name: b.name.trim(),
      category: b.category,
      brand: b.brand?.trim() || null,
      colors: b.colors || '[]',
      description,
      private_details: b.private_details || null,
      location: place.name,
      date: new Date(b.date),
      photo_url: req.files?.[0] ? '/api/v1/uploads/' + req.files[0].filename : null,
    },
  });

  if (type === 'FOUND') {
    const lostItems = await db.item.findMany({ where: { type: 'LOST', status: 'ACTIVE' } });
    for (const lost of lostItems) {
      if (lost.userId === req.user.id) continue;
      if (match(lost, item).score >= 0.3) {
        await db.notification.create({
          data: {
            userId: lost.userId,
            title: 'New match found',
            body: `${item.name} may be your ${lost.name}`,
            link: '/recommendations',
          },
        });
      }
    }
  }
  res.status(201).json({ id: item.id });
});

api.get('/items/:type/mine', async (req, res) => {
  const items = await db.item.findMany({
    where: { userId: req.user.id, type: req.params.type.toUpperCase() },
    orderBy: { created_at: 'desc' },
  });
  res.json(
    items.map((i) => ({
      ...publicItem(i),
      ...(i.type === 'FOUND' && { custody_deadline: deadline(i), reference_code: 'CLF-' + i.id }),
    }))
  );
});

api.patch('/items/lost/:id', async (req, res) => {
  if (!['CLOSED', 'RECOVERED'].includes(req.body.status)) {
    return res.status(400).json({ message: 'Invalid status' });
  }
  await db.item.updateMany({
    where: { id: Number(req.params.id), userId: req.user.id, type: 'LOST' },
    data: { status: req.body.status },
  });
  res.json({ ok: true });
});

api.post('/items/found/:id/extension', async (req, res) => {
  const item = await db.item.findFirst({
    where: { id: Number(req.params.id), userId: req.user.id, type: 'FOUND', status: 'ACTIVE' },
  });
  if (!item) return res.status(404).json({ message: 'Found item not found' });
  await db.notification.create({
    data: {
      userId: req.user.id,
      title: 'Extension requested',
      body: `48-hour custody extension noted for ${item.name}.`,
      link: '/my-reports',
    },
  });
  res.json({ ok: true });
});

api.get('/search', async (req, res) => {
  const { category, location, zone } = req.query;
  const zoneLocations = zone
    ? CAMPUS_LOCATIONS.filter((l) => l.zone === zone).map((l) => l.name)
    : null;
  const items = await db.item.findMany({
    where: {
      type: 'FOUND',
      status: 'ACTIVE',
      ...(category && { category }),
      ...(location && { location }),
      ...(!location && zoneLocations && { location: { in: zoneLocations } }),
    },
    orderBy: { created_at: 'desc' },
  });
  res.json(items.map(publicItem));
});

async function recommendations(userId) {
  const lost = await db.item.findMany({ where: { userId, type: 'LOST', status: 'ACTIVE' } });
  const found = await db.item.findMany({
    where: { type: 'FOUND', status: 'ACTIVE', userId: { not: userId } },
  });
  return found
    .map((f) => {
      const best = lost.map((l) => match(l, f)).sort((a, b) => b.score - a.score)[0];
      return best && { ...publicItem(f), ...best, foundItemId: f.id };
    })
    .filter((r) => r && r.score >= 0.3)
    .sort((a, b) => b.score - a.score);
}

api.get('/recommendations', async (req, res) => res.json(await recommendations(req.user.id)));

// ---------- dashboards ----------
api.get('/dashboard/student', async (req, res) => {
  const userId = req.user.id;
  const recs = await recommendations(userId);
  const mine = await db.item.findMany({ where: { userId }, orderBy: { created_at: 'desc' } });
  const recent = await db.item.findMany({
    where: { type: 'FOUND', status: 'ACTIVE' },
    orderBy: { id: 'desc' },
    take: 4,
  });
  res.json({
    lostReports: mine.filter((i) => i.type === 'LOST').length,
    foundReports: mine.filter((i) => i.type === 'FOUND').length,
    activeClaims: await db.claim.count({
      where: { userId, status: { in: ['UNDER_REVIEW', 'APPROVED'] } },
    }),
    recommendationsCount: recs.length,
    recommendations: recs.slice(0, 2),
    deadlines: mine
      .filter((i) => i.type === 'FOUND' && i.status === 'ACTIVE')
      .map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        photo_url: i.photo_url,
        found_on: i.date,
        custody_deadline: deadline(i),
      })),
    recentListings: recent.map(publicItem),
  });
});

api.get('/dashboard/finder', async (req, res) => {
  const items = await db.item.findMany({
    where: { userId: req.user.id, type: 'FOUND' },
    orderBy: { created_at: 'desc' },
  });
  res.json({
    items: items.map((i) => ({ ...publicItem(i), custody_deadline: deadline(i) })),
    claimsOnMyItems: items.length
      ? await db.claim.count({
          where: { itemId: { in: items.map((i) => i.id) }, status: 'UNDER_REVIEW' },
        })
      : 0,
    deadlineAlerts: items.filter(
      (i) => i.status === 'ACTIVE' && deadline(i) - Date.now() < 2 * 864e5
    ).length,
    completedHandovers: items.filter((i) => i.status === 'RETURNED').length,
  });
});

api.get('/dashboard/admin', async (req, res) => {
  if (req.user.role !== 'ADMIN') return res.status(403).json({ message: 'Admins only' });

  const now = new Date();
  const recovery = Array(12).fill(0);
  const returned = await db.item.findMany({
    where: { status: 'RETURNED' },
    select: { created_at: true },
  });
  for (const r of returned) {
    const monthsAgo =
      (now.getFullYear() - r.created_at.getFullYear()) * 12 +
      (now.getMonth() - r.created_at.getMonth());
    if (monthsAgo >= 0 && monthsAgo < 12) recovery[11 - monthsAgo] += 1;
  }

  const recentItems = await db.item.findMany({ orderBy: { created_at: 'desc' }, take: 5 });
  const recentClaims = await db.claim.findMany({
    orderBy: { created_at: 'desc' },
    take: 5,
    include: { item: { select: { name: true } } },
  });
  const audit = [
    ...recentItems.map((i) => ({
      id: `item-${i.id}`,
      action: `${i.type === 'LOST' ? 'Lost' : 'Found'}: ${i.name}`,
      entity_type: i.status,
      created_at: i.created_at,
    })),
    ...recentClaims.map((c) => ({
      id: `claim-${c.id}`,
      action: `Claim: ${c.item?.name || 'Item #' + c.itemId}`,
      entity_type: c.status,
      created_at: c.created_at,
    })),
  ]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 6);

  const activeFound = await db.item.findMany({
    where: { type: 'FOUND', status: 'ACTIVE' },
    select: { created_at: true },
  });
  const awaitingTransfer = activeFound.filter((i) => deadline(i) - Date.now() < 2 * 864e5).length;

  res.json({
    users: await db.user.count(),
    lost: await db.item.count({ where: { type: 'LOST' } }),
    found: await db.item.count({ where: { type: 'FOUND' } }),
    returnedThisMonth: returned.length,
    pendingClaims: await db.claim.count({ where: { status: 'UNDER_REVIEW' } }),
    disputedClaims: await db.claim.count({ where: { status: 'DISPUTED' } }),
    awaitingTransfer,
    flagged: 0,
    inCustody: activeFound.length,
    recovery,
    audit,
  });
});

// ---------- claims ----------
api.post('/claims', async (req, res) => {
  const item = await db.item.findFirst({
    where: { id: Number(req.body.found_item_id), type: 'FOUND', status: 'ACTIVE' },
  });
  if (!item || item.userId === req.user.id) {
    return res.status(400).json({ message: 'You cannot claim this item' });
  }
  res.json(await db.claim.create({ data: { userId: req.user.id, itemId: item.id } }));
});

api.get('/claims/mine', async (req, res) => {
  const claims = await db.claim.findMany({
    where: { userId: req.user.id, status: { not: 'DRAFT' } },
    include: { item: { select: { name: true } } },
    orderBy: { created_at: 'desc' },
  });
  res.json(
    claims.map((c) => ({
      ...c,
      answers: undefined,
      item: c.item?.name || 'Removed item',
    }))
  );
});

const QUESTIONS = [
  'What was inside or attached to the item?',
  'What mark or damage does it have?',
  'Where and when did you lose it?',
];
api.get('/claims/:id/questions', (req, res) => res.json(QUESTIONS));

api.post('/claims/:id/submit', multer().any(), async (req, res) => {
  await db.claim.updateMany({
    where: { id: Number(req.params.id), userId: req.user.id, status: 'DRAFT' },
    data: { answers: req.body.answers, status: 'UNDER_REVIEW' },
  });
  res.json({ ok: true });
});

api.post('/claims/:id/confirm-handover', async (req, res) => {
  const claim = await db.claim.findFirst({
    where: { id: Number(req.params.id), userId: req.user.id, status: 'APPROVED' },
  });
  if (!claim) return res.status(400).json({ message: 'Claim is not approved' });
  await db.claim.update({ where: { id: claim.id }, data: { status: 'COMPLETED' } });
  await db.item.update({ where: { id: claim.itemId }, data: { status: 'RETURNED' } });
  res.json({ ok: true });
});

api.get('/claims/:id/messages', (req, res) => res.json({ locked: true, messages: [] }));

// ---------- admin review ----------
api.use('/admin', (req, res, next) =>
  req.user.role === 'ADMIN' ? next() : res.status(403).json({ message: 'Admins only' })
);

api.get('/admin/claims', async (req, res) => {
  const claims = await db.claim.findMany({
    where: { status: 'UNDER_REVIEW' },
    include: {
      item: { select: { name: true, private_details: true } },
      user: { select: { name: true, email: true } },
    },
    orderBy: { created_at: 'desc' },
  });
  res.json(
    claims
      .filter((c) => c.item && c.user)
      .map((c) => {
        let answers = [];
        try {
          answers = JSON.parse(c.answers || '[]');
        } catch {
          answers = [];
        }
        return {
          id: c.id,
          item: c.item.name,
          private_details: c.item.private_details,
          claimant: c.user.name,
          email: c.user.email,
          questions: QUESTIONS,
          answers,
        };
      })
  );
});

api.post('/admin/claims/:id', async (req, res) => {
  const { decision } = req.body;
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    return res.status(400).json({ message: 'Invalid decision' });
  }
  const claim = await db.claim.findFirst({
    where: { id: Number(req.params.id), status: 'UNDER_REVIEW' },
  });
  if (!claim) return res.status(404).json({ message: 'This claim was already decided' });
  const taken = await db.claim.findFirst({
    where: { itemId: claim.itemId, status: { in: ['APPROVED', 'COMPLETED'] } },
  });
  if (decision === 'APPROVED' && taken) {
    return res.status(409).json({ message: 'Another claim for this item is already approved' });
  }
  const code = decision === 'APPROVED' ? 'HX-' + Math.floor(1000 + Math.random() * 9000) : null;
  await db.claim.update({
    where: { id: claim.id },
    data: { status: decision, handover_code: code },
  });
  await db.notification.create({
    data: {
      userId: claim.userId,
      title: decision === 'APPROVED' ? 'Claim approved' : 'Claim rejected',
      body: code
        ? 'Your handover code is ' + code
        : 'The admin could not verify your ownership.',
      link: '/claims',
    },
  });
  res.json({ ok: true });
});

// ---------- notifications ----------
api.get('/notifications', async (req, res) => {
  const where = { userId: req.user.id };
  res.json({
    items: await db.notification.findMany({ where, orderBy: { id: 'desc' } }),
    nextCursor: null,
    unread: await db.notification.count({ where: { ...where, is_read: false } }),
  });
});

api.post('/notifications/read-all', async (req, res) => {
  await db.notification.updateMany({ where: { userId: req.user.id }, data: { is_read: true } });
  res.json({ ok: true });
});

api.patch('/notifications/:id', async (req, res) => {
  await db.notification.updateMany({
    where: { id: Number(req.params.id), userId: req.user.id },
    data: { is_read: true },
  });
  res.json({ ok: true });
});

// ---------- global JSON error handler ----------
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Backend running on http://localhost:${port}`));
