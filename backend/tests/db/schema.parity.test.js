// The database built from supabase/migrations must equal prisma/schema.prisma. Needs TEST_PG_FULL_URL.
import { describe, it, expect, afterAll } from 'vitest';
import pg from 'pg';
import { buildCheckSql } from '../../scripts/schema-tools.mjs';

const run = process.env.TEST_PG_FULL_URL ? describe : describe.skip;
const pool = process.env.TEST_PG_FULL_URL ? new pg.Pool({ connectionString: process.env.TEST_PG_FULL_URL, max: 1 }) : null;
afterAll(async () => {
  await pool?.end();
});

run('schema parity (migrations vs prisma/schema.prisma)', () => {
  it('has no differences', async () => {
    expect((await pool.query(buildCheckSql())).rows[0].differences).toEqual([]);
  });
  it('detects a missing index (the check can fail)', async () => {
    await pool.query('begin');
    try {
      await pool.query('drop index "FoundItem_user_id_idx"');
      expect((await pool.query(buildCheckSql())).rows[0].differences).toEqual(['missing index FoundItem_user_id_idx']);
    } finally {
      await pool.query('rollback');
    }
  });
});
