// Run the 7-day transfer job once, right now (same code the BullMQ worker runs):  npm run job:custody
import 'dotenv/config';
import { runCustodyJob } from '../src/jobs/checkCustodyDeadlines.js';
import { db } from '../src/lib/db.js';

try {
  console.log('Result:', await runCustodyJob());
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
