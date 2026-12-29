// Usage: npm run create-admin -- "Admin Name" admin@uop.edu.pk StrongPassword123
import bcrypt from 'bcryptjs';
import { db } from './db.js';

const [, , nameArg, emailArg, passwordArg] = process.argv;
const name = nameArg?.trim();
const email = emailArg?.trim().toLowerCase();
const password = passwordArg;

if (!name || !email || !password || password.length < 6) {
  console.error('Usage: npm run create-admin -- "Full Name" email@uop.edu.pk password(6+ chars)');
  process.exit(1);
}

const user = await db.user.upsert({
  where: { email },
  update: { name, role: 'ADMIN', password: await bcrypt.hash(password, 10) },
  create: { name, email, role: 'ADMIN', password: await bcrypt.hash(password, 10) },
});

console.log(`Admin ready: ${user.email} (id=${user.id}, role=${user.role})`);
await db.$disconnect();
