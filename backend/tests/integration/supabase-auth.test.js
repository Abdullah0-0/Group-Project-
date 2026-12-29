import { describe, it, expect, beforeEach, vi } from 'vitest';
import supertest from 'supertest';
import { createApp } from '../../src/app.js';
import { db } from '../helpers/app.js';

describe('Supabase Auth bearer-token integration', () => {
  beforeEach(() => {
    db.reset();
    process.env.ALLOWED_DOMAIN = 'uop.edu.pk';
    process.env.ENFORCE_UNIVERSITY_DOMAIN = 'true';
    process.env.SUPER_ADMIN_EMAIL = '';
  });

  const makeUser = (email, metadata = {}) => ({
    id: '00000000-0000-4000-8000-000000000001',
    email,
    email_confirmed_at: '2026-12-19T00:00:00.000Z',
    user_metadata: { full_name: 'Test User', ...metadata },
  });

  it('verifies the access token with Supabase and creates a least-privilege student profile', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url, options) => {
      expect(options.headers.Authorization).toBe('Bearer valid-access-token');
      return new Response(JSON.stringify(makeUser('student@uop.edu.pk', { roles: ['ADMIN'] })), { status: 200 });
    }));
    const response = await supertest(createApp()).get('/api/v1/auth/me').set('Authorization', 'Bearer valid-access-token');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ email: 'student@uop.edu.pk', roles: ['STUDENT_STAFF'] });
    expect(response.body).not.toHaveProperty('auth_user_id');
    expect(response.body).not.toHaveProperty('google_id');
    expect(db._t.user[0].auth_user_id).toBe('00000000-0000-4000-8000-000000000001');
    vi.unstubAllGlobals();
  });

  it('allows any verified email domain when ENFORCE_UNIVERSITY_DOMAIN is false (default)', async () => {
    process.env.ENFORCE_UNIVERSITY_DOMAIN = 'false';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(makeUser('student@gmail.com')), { status: 200 })));
    const response = await supertest(createApp()).get('/api/v1/auth/me').set('Authorization', 'Bearer token');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ email: 'student@gmail.com', roles: ['STUDENT_STAFF'] });
    expect(db._t.user).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('rejects unverified email/password accounts until email is confirmed', async () => {
    process.env.ENFORCE_UNIVERSITY_DOMAIN = 'false';
    const unverified = { ...makeUser('newuser@gmail.com'), email_confirmed_at: null };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(unverified), { status: 200 })));
    const response = await supertest(createApp()).get('/api/v1/auth/me').set('Authorization', 'Bearer token');
    expect(response.status).toBe(403);
    expect(response.body.message).toMatch(/verify your email/i);
    expect(db._t.user).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('rejects accounts outside the university email domain when ENFORCE_UNIVERSITY_DOMAIN is true', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(makeUser('student@gmail.com')), { status: 200 })));
    const response = await supertest(createApp()).get('/api/v1/auth/me').set('Authorization', 'Bearer token');
    expect(response.status).toBe(403);
    expect(db._t.user).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('does not trust user metadata to grant administrator privileges', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(makeUser('student@uop.edu.pk', { roles: ['ADMIN'], is_super_admin: true })), { status: 200 })));
    const response = await supertest(createApp()).get('/api/v1/auth/me').set('Authorization', 'Bearer token');
    expect(response.status).toBe(200);
    expect(response.body.roles).toEqual(['STUDENT_STAFF']);
    expect(response.body.is_super_admin).toBe(false);
    vi.unstubAllGlobals();
  });

  it('grants the bootstrap super-admin role only to the exact server-configured email', async () => {
    process.env.SUPER_ADMIN_EMAIL = 'root@uop.edu.pk';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(makeUser('root@uop.edu.pk')), { status: 200 })));
    const response = await supertest(createApp()).get('/api/v1/auth/me').set('Authorization', 'Bearer token');
    expect(response.status).toBe(200);
    expect(response.body.roles).toEqual(['ADMIN']);
    expect(response.body.is_super_admin).toBe(true);
    vi.unstubAllGlobals();
  });

  it('returns 401 for missing or invalid access tokens', async () => {
    const app = supertest(createApp());
    expect((await app.get('/api/v1/auth/me')).status).toBe(401);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    expect((await app.get('/api/v1/auth/me').set('Authorization', 'Bearer expired')).status).toBe(401);
    vi.unstubAllGlobals();
  });
});
