// Proves that THIS computer can use the Supabase database through Prisma (the one path that could not be tested elsewhere).
//   npm run db:smoke
// It only READS. It checks: connection through the pooler, every table, fuzzy text search (pg_trgm) and the vector type.
import 'dotenv/config';
import { db } from '../src/lib/db.js';

const step = async (label, fn) => {
  try {
    const out = await fn();
    console.log(`  OK   ${label}${out !== undefined ? ': ' + out : ''}`);
    return true;
  } catch (e) {
    console.log(`  FAIL ${label}\n       ${String(e.message).split('\n').filter(Boolean).slice(-2).join(' | ')}`);
    return false;
  }
};

console.log('Checking the Supabase database through Prisma...\n');
const results = [
  await step(
    'connect (DATABASE_URL, transaction pooler)',
    async () =>
      (await db.$queryRaw`select current_database() as d, version() as v`).map(
        (r) => `${r.d}, ${String(r.v).split(' ').slice(0, 2).join(' ')}`,
      )[0],
  ),
];
for (const model of [
  'user',
  'campusLocation',
  'lostItem',
  'foundItem',
  'ownershipClaim',
  'administrationCustody',
  'notification',
  'message',
  'auditLog',
  'recommendation',
]) {
  results.push(await step(`table ${model}`, async () => `${await db[model].count()} rows`));
}
results.push(
  await step('fuzzy text search (pg_trgm similarity)', async () =>
    Number((await db.$queryRaw`select similarity('wallet', 'walet') as s`)[0].s).toFixed(2),
  ),
);
results.push(
  await step('vector type and cosine distance (pgvector)', async () =>
    Number((await db.$queryRaw`select '[1,2,3]'::vector(3) <=> '[1,2,4]'::vector(3) as d`)[0].d).toFixed(4),
  ),
);
results.push(
  await step(
    'a text id compared with a text[] parameter (as the matching SQL does)',
    async () => (await db.$queryRaw`select count(*)::int as n from "FoundItem" where id = any(${['a', 'b']}::text[])`)[0].n + ' rows',
  ),
);

await db.$disconnect();
const failed = results.filter((r) => !r).length;
console.log(
  failed ? `\n${failed} check(s) FAILED. Send me the lines marked FAIL.` : '\nAll checks passed: Prisma can use your Supabase database.',
);
process.exit(failed ? 1 : 0);
