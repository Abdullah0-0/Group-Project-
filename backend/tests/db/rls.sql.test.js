// Verifies prisma/rls.sql on a real PostgreSQL by acting as the Supabase API roles (anon / authenticated).
// Local Postgres has no Supabase roles, so the test creates them and copies Supabase's default behaviour
// (every new table in public is granted to anon/authenticated), which is exactly the exposure rls.sql removes.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';

const run = process.env.TEST_PG_URL ? describe : describe.skip;
const sql = readFileSync(new URL('../../prisma/rls.sql', import.meta.url), 'utf8');
const pool = globalThis.__raw?.pool;

async function asRole(role, query, params) {
  const c = await pool.connect();
  try {
    await c.query(`set role ${role}`);
    return await c.query(query, params);
  } finally {
    await c.query('reset role').catch(() => {});
    c.release();
  }
}
const denied = async (role, q) => {
  await expect(asRole(role, q)).rejects.toMatchObject({ code: '42501' });
};

run('prisma/rls.sql locks the public schema against the Supabase API roles', () => {
  beforeAll(async () => {
    for (const r of ['anon', 'authenticated', 'service_role'])
      await pool.query(
        `do $$ begin if not exists (select 1 from pg_roles where rolname='${r}') then create role ${r} nologin; end if; end $$`,
      );
    await pool.query('alter role service_role bypassrls'); // on Supabase the service role bypasses RLS (it is for trusted server code only)
    await pool.query('drop table if exists rlst_secret, rlst_later cascade; drop function if exists rlst_fn()');
    // simulate Supabase defaults: API roles get everything on new objects in public
    await pool.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
                      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
                      grant usage on schema public to anon, authenticated, service_role`);
    await pool.query(
      `create table rlst_secret(id int primary key, private_details text); insert into rlst_secret values (1, 'v1:ciphertext')`,
    );
    await pool.query(`create function rlst_fn() returns int language sql as 'select 42'`);
  });
  afterAll(async () => {
    await pool.query('drop table if exists rlst_secret, rlst_later cascade; drop function if exists rlst_fn()');
    await pool.query(`alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
                      alter default privileges in schema public revoke all on functions from anon, authenticated, service_role`);
  });

  it('BEFORE: the exposure is real (anon can read the table)', async () => {
    expect((await asRole('anon', 'select * from rlst_secret')).rows).toHaveLength(1);
    expect((await asRole('anon', 'select rlst_fn() as v')).rows[0].v).toBe(42);
  });

  it('AFTER: anon and authenticated can no longer read, write or call functions', async () => {
    await pool.query(sql);
    for (const role of ['anon', 'authenticated']) {
      await denied(role, 'select * from rlst_secret');
      await denied(role, "insert into rlst_secret values (2, 'x')");
      await denied(role, "update rlst_secret set private_details = 'x'");
      await denied(role, 'delete from rlst_secret');
      await denied(role, 'select rlst_fn()');
    }
  });
  it('row level security is ON for every table in public', async () => {
    const { rows } = await pool.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });
  it('the owner (Express/Prisma) and service_role are unaffected', async () => {
    expect((await pool.query('select * from rlst_secret')).rows).toHaveLength(1);
    expect((await asRole('service_role', 'select * from rlst_secret')).rows).toHaveLength(1);
    expect((await pool.query('select rlst_fn() as v')).rows[0].v).toBe(42);
  });
  it('a table created AFTER the script is private to the API roles too', async () => {
    await pool.query('create table rlst_later(id int)');
    await denied('anon', 'select * from rlst_later');
    await denied('authenticated', 'select * from rlst_later');
    expect((await pool.query('select count(*)::int as n from rlst_later')).rows[0].n).toBe(0);
  });
  it('is idempotent', async () => {
    await pool.query(sql);
    await pool.query(sql);
    await denied('anon', 'select * from rlst_secret');
  });
  it('runs cleanly on a database that has no Supabase roles (e.g. CI before roles exist)', async () => {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = 'definitely_not_a_role') then null; end if; end $$`);
      await c.query(sql);
      await c.query('rollback');
    } finally {
      c.release();
    }
  });
});
