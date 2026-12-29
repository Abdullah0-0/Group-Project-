import supertest from 'supertest';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { encrypt } from '../../src/utils/crypto.js';

export const db = globalThis.__fakeDb;

/** Fresh app per test file; `x-test-user: <id>` signs a request in as that user (test seam, same as a valid session). */
export function buildApp(opts = {}) {
  return createApp({
    beforeRoutes: (a) =>
      a.use(async (req, _res, next) => {
        const id = req.get('x-test-user');
        if (id) req.user = await db.user.findUnique({ where: { id } });
        next();
      }),
    ...opts,
  });
}
export const makeApp = (opts) => supertest(buildApp(opts));

export const DAY = 86_400_000;
export async function seedBase() {
  const lib = await db.campusLocation.create({
    data: { name: 'Main Library', zone: 'Academic' },
  });
  const cafe = await db.campusLocation.create({
    data: { name: 'Cafeteria', zone: 'Common' },
  });
  const adminOffice = await db.campusLocation.create({
    data: { name: 'Admin Block', zone: 'Admin' },
  });
  const mk = (name, extra = {}) =>
    db.user.create({
      data: {
        google_id: `g-${name}`,
        email: `${name}@uop.edu.pk`,
        name,
        ...extra,
      },
    });
  const student = await mk('student'),
    student2 = await mk('student2');
  const finder = await mk('finder', { roles: ['STUDENT_STAFF', 'FINDER'] });
  const admin = await mk('admin', { roles: ['ADMIN'] });
  const superAdmin = await mk('root', {
    roles: ['ADMIN'],
    is_super_admin: true,
  });
  return {
    lib,
    cafe,
    adminOffice,
    student,
    student2,
    finder,
    admin,
    superAdmin,
  };
}

export async function makeFound(base, over = {}) {
  return db.foundItem.create({
    data: {
      user_id: base.finder.id,
      name: 'Black leather wallet',
      category: 'WALLET',
      colors: ['Black'],
      public_description: 'Slim black wallet found near the library entrance',
      private_details: encrypt('Contains a blue Meezan card and a gym card; scratch on the back'),
      location_id: base.lib.id,
      found_at: new Date(Date.now() - DAY),
      photo_keys: ['uploads/x/1.jpg'],
      custody_deadline: new Date(Date.now() + 6 * DAY),
      ...over,
    },
  });
}

export const jpeg = (opts = {}) =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#c33' } })
    .jpeg()
    .withExif(opts.exif ?? {})
    .toBuffer();
export const png = () =>
  sharp({ create: { width: 32, height: 32, channels: 4, background: '#38f' } })
    .png()
    .toBuffer();
export const fakePdf = () => Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
export const lostForm = (over = {}) => ({
  name: 'Black wallet',
  category: 'WALLET',
  location_id: 'loc-1',
  colors: JSON.stringify(['Black']),
  brand: '',
  description: 'Slim black leather wallet with a university ID inside',
  date: new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10),
  time: '',
  private_details: '',
  ...over,
});
export { randomUUID };
