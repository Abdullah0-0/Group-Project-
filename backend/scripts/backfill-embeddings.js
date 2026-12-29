// Queues active items for the Supabase matching-worker Edge Function.
// Set GEMINI_API_KEY as an Edge Function secret before running this script.
import 'dotenv/config';
import { backfillEmbeddings } from '../src/services/embeddings.service.js';
import { db } from '../src/lib/db.js';

try {
  const force = process.argv.includes('--force');
  console.log('Gemini embedding jobs:', await backfillEmbeddings({ force }));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
