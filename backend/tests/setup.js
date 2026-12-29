import { vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { createFakeDb } from './helpers/fakeDb.js';
import { createPgRaw } from './helpers/pgRaw.js';

Object.assign(process.env, {
  NODE_ENV: 'test',
  ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
  ALLOWED_DOMAIN: 'uop.edu.pk',
  ENFORCE_UNIVERSITY_DOMAIN: 'true',
  FRONTEND_URL: 'http://localhost:5173',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
  SUPER_ADMIN_EMAIL: '',
  CAMPUS_UTC_OFFSET: '+05:00',
});

globalThis.__raw = process.env.TEST_PG_URL ? createPgRaw(process.env.TEST_PG_URL) : undefined;
globalThis.__fakeDb = createFakeDb({ raw: globalThis.__raw });
globalThis.__objects = new Map(); // in-memory object storage
globalThis.__jobs = [];

vi.mock('../src/lib/db.js', () => ({ db: globalThis.__fakeDb }));
vi.mock('../src/lib/supabaseStorage.js', () => ({
  uploadObject: async (_bucket, key, body, type) => {
    globalThis.__objects.set(key, { body, type });
  },
  removeObjects: async (_bucket, keys) => keys.forEach((key) => globalThis.__objects.delete(key)),
  createSignedUrl: async (_bucket, key, exp) => `https://storage.test/${key}?X-Expires=${exp}`,
}));
vi.mock('../src/jobs/queue.js', () => ({
  QUEUE: 'test',
  getQueue: () => ({}),
  enqueue: async (kind, id) => {
    globalThis.__jobs.push({ name: kind, data: { kind, id } });
    return true;
  },
  enqueueLostItem: async (id) => {
    globalThis.__jobs.push({ name: 'PROCESS_LOST_ITEM', data: { id } });
    return true;
  },
  enqueueFoundItem: async (id) => {
    globalThis.__jobs.push({ name: 'PROCESS_FOUND_ITEM', data: { id } });
    return true;
  },
}));

beforeEach(() => {
  globalThis.__fakeDb.reset();
  globalThis.__objects.clear();
  globalThis.__jobs.length = 0;
});
