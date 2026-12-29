import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

describe('supabase/migrations stay in step with the files the npm scripts use', () => {
  const files = readdirSync(new URL('supabase/migrations/', root));
  it('migration files are applied in a stable, sorted order', () => {
    expect(files).toEqual([...files].sort());
    expect(files.map((f) => f.replace(/^\d+_/, '').replace('.sql', ''))).toEqual([
      'enable_extensions',
      'app_schema',
      'db_constraints',
      'lock_down_public',
      'storage_buckets',
      'queues_and_job_functions',
      'cron_schedules',
      'foreign_key_indexes',
    ]);
  });
  it('prisma/constraints.sql and prisma/rls.sql are identical to their migration copies', () => {
    expect(read('supabase/migrations/20261217090200_db_constraints.sql')).toBe(read('backend/prisma/constraints.sql'));
    expect(read('supabase/migrations/20261217090300_lock_down_public.sql')).toBe(read('backend/prisma/rls.sql'));
  });
  it('the buckets migration keeps both buckets private', () => {
    const sql = read('supabase/migrations/20261217090400_storage_buckets.sql');
    expect(sql).not.toMatch(/\btrue\b\s*,\s*\d/); // public flag is never true
    expect(sql).toMatch(/'item-photos',\s+'item-photos',\s+false/);
    expect(sql).toMatch(/'claim-evidence',\s+'claim-evidence',\s+false/);
  });
  it('every public function in the job migration is locked away from the API roles', () => {
    const sql = read('supabase/migrations/20261217090500_queues_and_job_functions.sql');
    const created = [...sql.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1]);
    for (const fn of created) expect(sql, fn).toMatch(new RegExp(`revoke all on function public\\.${fn}\\(`));
  });
  it('no secret or key is committed in any migration', () => {
    for (const f of files)
      expect(read(`supabase/migrations/${f}`), f).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}|sb_secret_|service_role_key\s*=|password\s*=/i);
  });
});
