import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { CAMPUS_LOCATIONS } from './locations.js';

for (const { name, zone } of CAMPUS_LOCATIONS) {
  await db.location.upsert({
    where: { name },
    update: { zone },
    create: { name, zone },
  });
}

const adminEmail = (process.env.ADMIN_EMAIL || 'admin@uop.edu.pk').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
const adminName = process.env.ADMIN_NAME || 'Campus Admin';

await db.user.upsert({
  where: { email: adminEmail },
  update: {},
  create: {
    email: adminEmail,
    name: adminName,
    role: 'ADMIN',
    password: bcrypt.hashSync(adminPassword, 10),
  },
});

console.log(`SQLite database ready (${CAMPUS_LOCATIONS.length} campus locations, admin: ${adminEmail})`);
await db.$disconnect();
