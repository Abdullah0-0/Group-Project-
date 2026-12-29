import { describe, it, expect, beforeEach } from 'vitest';
import { makeApp, seedBase, db } from '../helpers/app.js';

let req, base;
beforeEach(async () => {
  req = makeApp();
  base = await seedBase();
});
const as = (r, u) => r.set('x-test-user', u.id);

describe('authentication is enforced on every protected route', () => {
  const protectedRoutes = [
    ['get', '/api/v1/items/lost/mine'],
    ['post', '/api/v1/items/lost'],
    ['get', '/api/v1/items/found/mine'],
    ['post', '/api/v1/items/found'],
    ['get', '/api/v1/recommendations'],
    ['get', '/api/v1/claims/mine'],
    ['post', '/api/v1/claims'],
    ['get', '/api/v1/claims/x/messages'],
    ['post', '/api/v1/claims/x/messages'],
    ['get', '/api/v1/notifications'],
    ['get', '/api/v1/notifications/stream'],
    ['get', '/api/v1/dashboard/student'],
    ['get', '/api/v1/dashboard/finder'],
    ['get', '/api/v1/dashboard/admin'],
    ['get', '/api/v1/files/abc/url'],
    ['delete', '/api/v1/account'],
    ['get', '/api/v1/admin/users'],
    ['get', '/api/v1/admin/claims'],
    ['post', '/api/v1/admin/jobs/custody'],
    ['get', '/api/v1/admin/export'],
  ];
  it.each(protectedRoutes)('%s %s -> 401 when signed out', async (m, url) => {
    expect((await req[m](url)).status).toBe(401);
  });
  it('public routes work signed out', async () => {
    for (const url of ['/health', '/api/v1/search', '/api/v1/items/found', '/api/v1/locations'])
      expect((await req.get(url)).status, url).toBe(200);
    expect((await req.get('/api/v1/auth/me')).status).toBe(401);
  });
  it('a deactivated user is refused even with an injected test identity', async () => {
    await db.user.update({
      where: { id: base.student.id },
      data: { is_active: false },
    });
    expect((await as(req.get('/api/v1/dashboard/student'), base.student)).status).toBe(403);
  });
});

describe('role permissions (spec section 3): unauthorized actions return 403', () => {
  it('students and finders cannot touch /admin/*', async () => {
    for (const u of [base.student, base.finder])
      for (const url of [
        '/api/v1/admin/users',
        '/api/v1/admin/claims',
        '/api/v1/admin/audit',
        '/api/v1/admin/custody',
        '/api/v1/admin/export',
        '/api/v1/dashboard/admin',
      ])
        expect((await as(req.get(url), u)).status, `${u.name} ${url}`).toBe(403);
    expect((await as(req.post('/api/v1/admin/jobs/custody'), base.student)).status).toBe(403);
    expect((await as(req.post('/api/v1/admin/claims/x/decision').send({ decision: 'APPROVED' }), base.finder)).status).toBe(403);
  });
  it('admins cannot submit reports, claim items or use student views', async () => {
    expect((await as(req.post('/api/v1/items/lost').field('name', 'x'), base.admin)).status).toBe(403);
    expect((await as(req.post('/api/v1/items/found').field('name', 'x'), base.admin)).status).toBe(403);
    expect((await as(req.post('/api/v1/claims').send({ found_item_id: 'x' }), base.admin)).status).toBe(403);
    expect((await as(req.get('/api/v1/dashboard/student'), base.admin)).status).toBe(403);
    expect((await as(req.get('/api/v1/recommendations'), base.admin)).status).toBe(403);
  });
  it('a plain student has no finder dashboard until they submit a found item', async () => {
    expect((await as(req.get('/api/v1/dashboard/finder'), base.student)).status).toBe(403);
    expect((await as(req.get('/api/v1/dashboard/finder'), base.finder)).status).toBe(200);
  });
  it('only the super-admin can grant or revoke ADMIN; admin accounts need a university email', async () => {
    const target = await db.user.create({
      data: { google_id: 'g-t', email: 't@uop.edu.pk', name: 'T' },
    });
    const outsider = await db.user.create({
      data: { google_id: 'g-o', email: 'o@gmail.com', name: 'O' },
    });
    expect((await as(req.patch(`/api/v1/admin/users/${target.id}`).send({ roles: ['ADMIN'] }), base.admin)).status).toBe(403);
    expect((await as(req.patch(`/api/v1/admin/users/${outsider.id}`).send({ roles: ['ADMIN'] }), base.superAdmin)).status).toBe(422);
    const ok = await as(req.patch(`/api/v1/admin/users/${target.id}`).send({ roles: ['ADMIN'] }), base.superAdmin);
    expect(ok.status).toBe(200);
    expect(ok.body.roles).toEqual(['ADMIN']); // ADMIN never overlaps with other roles
    expect((await as(req.patch(`/api/v1/admin/users/${base.superAdmin.id}`).send({ is_active: false }), base.superAdmin)).status).toBe(403); // super-admin cannot be demoted/disabled
    expect(db._t.auditLog.some((a) => a.action === 'USER_UPDATED')).toBe(true);
  });
});

describe('transport and header hardening', () => {
  it('sets security headers', async () => {
    const r = await req.get('/health');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['content-security-policy']).toBeTruthy();
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
  it('blocks cross-origin state-changing requests, allows the frontend origin', async () => {
    expect((await as(req.delete('/api/v1/account').set('Origin', 'https://evil.example'), base.student)).status).toBe(403);
    expect((await as(req.post('/api/v1/notifications/read-all').set('Origin', 'http://localhost:5173'), base.student)).status).toBe(200);
  });
  it('malformed JSON and unknown routes return JSON errors', async () => {
    expect((await req.post('/api/v1/claims').set('Content-Type', 'application/json').send('{bad')).status).toBe(400);
    const r = await req.get('/api/v1/nope');
    expect(r.status).toBe(404);
    expect(r.body.message).toBeTruthy();
  });
  it('rate limits: 429 after 60 searches per minute', async () => {
    const fresh = makeApp();
    let last;
    for (let i = 0; i < 61; i++) last = await fresh.get('/api/v1/search');
    expect(last.status).toBe(429);
  });
  it('rate limits: 6th lost report within an hour -> 429', async () => {
    const fresh = makeApp();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await as(fresh.post('/api/v1/items/lost'), base.student)).status);
    expect(statuses.slice(0, 5).every((s) => s !== 429)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
  it('rate limits: 4th claim within an hour -> 429', async () => {
    const fresh = makeApp();
    const s = [];
    for (let i = 0; i < 4; i++) s.push((await as(fresh.post('/api/v1/claims').send({ found_item_id: 'nope' }), base.student)).status);
    expect(s[3]).toBe(429);
  });
});

describe('Supabase Auth API', () => {
  it('does not expose the retired Passport Google callback', async () => {
    expect((await req.get('/auth/google')).status).toBe(404);
    expect((await req.get('/auth/google/callback')).status).toBe(404);
  });
  it('returns the signed-in profile without internal identity fields', async () => {
    const me = await as(req.get('/api/v1/auth/me'), base.student);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: 'student@uop.edu.pk', roles: ['STUDENT_STAFF'] });
    expect(JSON.stringify(me.body)).not.toMatch(/google_id|auth_user_id/);
  });
  it('logout endpoint is safe and does not rely on a server-side session', async () => {
    const out = await req.post('/api/v1/auth/logout');
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ ok: true });
  });
});
