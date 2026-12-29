// Runs supabase/migrations/*_queues_and_job_functions.sql on a real PostgreSQL that has the REAL schema
// (supabase/migrations/*_app_schema.sql). Needs TEST_PG_FULL_URL (see README). pgmq is replaced by a tiny stand-in,
// because the pgmq extension is not installable here; the real pgmq is exercised on Supabase itself.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import pg from 'pg';

const run = process.env.TEST_PG_FULL_URL ? describe : describe.skip;
const migration = (name) => readFileSync(new URL(`../../../supabase/migrations/${name}`, import.meta.url), 'utf8');
const pool = process.env.TEST_PG_FULL_URL ? new pg.Pool({ connectionString: process.env.TEST_PG_FULL_URL, max: 3 }) : null;
const q = async (sql, params = []) => (await pool.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

const H = (n) => `interval '${n} hours'`;
const D = (n) => `interval '${n} days'`;
const UTC_NOW = "(now() at time zone 'utc')";

let ids;
async function found(over = {}) {
  const o = { name: 'Wallet', status: 'ACTIVE', deadline: `${UTC_NOW} - ${H(1)}`, user: ids.finder, ...over };
  const r = await one(
    `insert into "FoundItem"(user_id, name, category, public_description, location_id, found_at, custody_deadline, reference_code, status)
     values ($1, $2, 'WALLET', 'desc', $3, ${UTC_NOW} - ${D(8)}, ${o.deadline}, 'ref-' || gen_random_uuid(), $4::"FoundItemStatus") returning id`,
    [o.user, o.name, ids.loc, o.status],
  );
  return r.id;
}
const claim = async (foundId, status, extra = '') =>
  (
    await one(
      `insert into "OwnershipClaim"(found_item_id, claimant_id, status ${extra ? ', ' + extra.cols : ''}) values ($1, $2, $3::"ClaimStatus" ${extra ? ', ' + extra.vals : ''}) returning id`,
      [foundId, ids.student, status],
    )
  ).id;
const state = async (id) => one('select status, custody_deadline from "FoundItem" where id = $1', [id]);
const audits = (action) => q('select * from "AuditLog" where action = $1', [action]);
const notes = (type) => q('select * from "Notification" where type = $1', [type]);
const custody = () => q('select * from "AdministrationCustody"');
const callCustody = async () => (await one('select public.run_custody_check() as r')).r;

run('SQL job functions on the real schema', () => {
  beforeAll(async () => {
    await pool.query(`create schema if not exists pgmq;
      create table if not exists pgmq.stub_messages(id bigserial primary key, queue text, msg jsonb);
      create or replace function pgmq."create"(queue_name text) returns void language sql as $$ select 1 $$;
      create or replace function pgmq.send(queue_name text, msg jsonb, delay integer default 0) returns bigint language sql as $$ insert into pgmq.stub_messages(queue, msg) values (queue_name, msg) returning id $$;`);
    await pool.query(migration('20261217090500_queues_and_job_functions.sql'));
  });
  afterAll(async () => {
    await pool?.end();
  });
  beforeEach(async () => {
    await pool.query(
      'truncate "AuditLog","Message","Notification","Recommendation","AdministrationCustody","OwnershipClaim","FoundItem","LostItem","CampusLocation","User" cascade; truncate pgmq.stub_messages',
    );
    const u = async (name, roles = '{STUDENT_STAFF}') =>
      (
        await one(`insert into "User"(google_id, email, name, roles) values ($1, $2, $1, $3::"Role"[]) returning id`, [
          name,
          `${name}@uop.edu.pk`,
          roles,
        ])
      ).id;
    ids = {
      finder: await u('finder'),
      student: await u('student'),
      admin1: await u('admin1', '{ADMIN}'),
      admin2: await u('admin2', '{ADMIN}'),
    };
    ids.loc = (await one(`insert into "CampusLocation"(name, zone) values ('Library', 'Academic') returning id`)).id;
  });

  describe('custody check (spec section 9)', () => {
    it('ACTIVE item with no claims is transferred: custody row, status, notifications, audit', async () => {
      const id = await found();
      const s = await callCustody();
      expect(s).toMatchObject({ checked: 1, transferred: 1, failed: 0 });
      expect((await state(id)).status).toBe('TRANSFERRED_TO_ADMIN');
      expect(await custody()).toMatchObject([{ found_item_id: id, status: 'HELD', custody_notes: 'Auto-transferred at deadline' }]);
      expect((await notes('ITEM_TRANSFERRED')).map((n) => n.user_id).sort()).toEqual([ids.admin1, ids.admin2, ids.finder].sort());
      expect(await audits('ITEM_AUTO_TRANSFERRED')).toHaveLength(1);
      expect((await audits('JOB_RUN'))[0].new_value).toMatchObject({ transferred: 1 });
    });
    it('is idempotent: a second run or an existing custody record never duplicates or re-notifies', async () => {
      await found();
      await callCustody();
      expect(await callCustody()).toMatchObject({ checked: 0 });
      const racy = await found({ name: 'Racy' });
      await pool.query('insert into "AdministrationCustody"(found_item_id) values ($1)', [racy]);
      expect(await callCustody()).toMatchObject({ skipped: 1, transferred: 0 });
      expect(await custody()).toHaveLength(2);
      expect((await notes('ITEM_TRANSFERRED')).filter((n) => n.body.includes('Racy'))).toHaveLength(0);
    });
    it('an open claim (under review / disputed / pending) flags the item instead of transferring it', async () => {
      for (const st of ['UNDER_REVIEW', 'DISPUTED', 'PENDING']) {
        const id = await found({ status: 'PENDING_CLAIM', name: st });
        await pool.query(`insert into "OwnershipClaim"(found_item_id, claimant_id, status) values ($1, $2, $3::"ClaimStatus")`, [
          id,
          (await one(`insert into "User"(google_id,email,name) values ($1,$1,$1) returning id`, [`c-${st}`])).id,
          st,
        ]);
      }
      expect(await callCustody()).toMatchObject({ flagged: 3, transferred: 0 });
      expect((await q('select distinct status from "FoundItem"')).map((r) => r.status)).toEqual(['PENDING_ADMIN_DECISION']);
      expect(await custody()).toHaveLength(0);
      expect((await notes('ITEM_NEEDS_DECISION')).length).toBe(6);
    });
    it('an APPROVED claim: deadline extended 48h from now, admins alerted, status kept', async () => {
      const id = await found({ status: 'PENDING_CLAIM' });
      await claim(id, 'APPROVED');
      expect(await callCustody()).toMatchObject({ extended: 1 });
      const { custody_deadline: d, status } = await state(id);
      const hours = (await one(`select extract(epoch from ($1::timestamp - ${UTC_NOW})) / 3600 as h`, [d])).h;
      expect(Number(hours)).toBeGreaterThan(47.9);
      expect(Number(hours)).toBeLessThan(48.1);
      expect(status).toBe('PENDING_CLAIM');
      expect(await custody()).toHaveLength(0);
      expect((await notes('HANDOVER_PENDING')).length).toBe(2);
    });
    it('leaves returned and not-yet-due items alone (an extended deadline is respected)', async () => {
      await found({ status: 'RETURNED' });
      await found({ deadline: `${UTC_NOW} + ${D(1)}` });
      expect(await callCustody()).toMatchObject({ checked: 0 });
    });
    it('uses UTC even when the database session timezone is not UTC', async () => {
      const due = await found({ name: 'due', deadline: `${UTC_NOW} - ${H(1)}` });
      const notDue = await found({ name: 'not due', deadline: `${UTC_NOW} + ${H(2)}` });
      const c = await pool.connect();
      try {
        await c.query("set timezone = 'Asia/Karachi'");
        await c.query('select public.run_custody_check()');
      } finally {
        await c.query('reset timezone');
        c.release();
      }
      expect((await state(due)).status).toBe('TRANSFERRED_TO_ADMIN');
      expect((await state(notDue)).status).toBe('ACTIVE'); // a naive now() comparison would have transferred it 5 hours early
    });
    it('one failing item does not stop the others, and the failure is audited', async () => {
      await found({ name: 'BOOM' });
      await found({ name: 'fine' });
      await pool.query(`create or replace function pg_temp.x() returns void language sql as 'select 1'`);
      await pool.query(`create function public.test_boom() returns trigger language plpgsql as $$ begin if old.name = 'BOOM' then raise exception 'boom'; end if; return new; end $$;
                        create trigger test_boom before update on "FoundItem" for each row execute function public.test_boom();`);
      try {
        expect(await callCustody()).toMatchObject({ failed: 1, transferred: 1 });
      } finally {
        await pool.query('drop trigger test_boom on "FoundItem"; drop function public.test_boom()');
      }
      expect(await audits('CUSTODY_ITEM_FAILED')).toHaveLength(1);
    });
    it('sends one 48h warning per item and one overdue-handover alert per claim', async () => {
      await found({ deadline: `${UTC_NOW} + ${H(24)}` });
      expect(await callCustody()).toMatchObject({ warned: 1 });
      expect(await callCustody()).toMatchObject({ warned: 0 });
      expect((await notes('DEADLINE_WARNING')).filter((n) => n.user_id === ids.finder)).toHaveLength(1);
      const item = await found({ status: 'PENDING_CLAIM', deadline: `${UTC_NOW} + ${D(3)}` });
      await claim(item, 'APPROVED', { cols: 'reviewed_at', vals: `${UTC_NOW} - ${D(3)}` });
      expect(await callCustody()).toMatchObject({ staleHandovers: 1 });
      expect(await callCustody()).toMatchObject({ staleHandovers: 0 });
      expect(await notes('HANDOVER_OVERDUE')).toHaveLength(2);
    });
    it('a job-level failure is rolled back as a whole and logged as JOB_FAILED, never silent', async () => {
      await found();
      await pool.query(`create function public.test_block() returns trigger language plpgsql as $$ begin if new.type = 'DEADLINE_WARNING' then raise exception 'cannot notify'; end if; return new; end $$;
                        create trigger test_block before insert on "Notification" for each row execute function public.test_block();`);
      await found({ name: 'warn me', deadline: `${UTC_NOW} + ${H(5)}` });
      try {
        expect(await callCustody()).toEqual({ error: 'cannot notify' });
      } finally {
        await pool.query('drop trigger test_block on "Notification"; drop function public.test_block()');
      }
      expect((await audits('JOB_FAILED'))[0].new_value).toEqual({ error: 'cannot notify' });
      expect(await custody()).toHaveLength(0); // the transfer was rolled back
      expect((await q('select status from "FoundItem" where name = $1', ['Wallet']))[0].status).toBe('ACTIVE');
    });
    it('every new notification emits a NOTIFY for the live SSE feed', async () => {
      const c = await pool.connect();
      const got = [];
      c.on('notification', (m) => got.push(JSON.parse(m.payload)));
      try {
        await c.query('listen new_notification');
        await pool.query(`select public.job_notify($1, 'T', 'x', 'y')`, [ids.student]);
        await new Promise((r) => setTimeout(r, 150));
      } finally {
        await c.query('unlisten *');
        c.release();
      }
      expect(got).toEqual([expect.objectContaining({ user_id: ids.student })]);
    });
  });

  describe('retention (spec section 16)', () => {
    const age = (table, id, col, days) => pool.query(`update "${table}" set ${col} = ${UTC_NOW} - ${D(days)} where id = $1`, [id]);
    it('auto-closes, anonymises per the schedule, queues file deletions, keeps statistics fields, and is safe to re-run', async () => {
      const lost = async () =>
        (
          await one(
            `insert into "LostItem"(user_id, name, category, description, location_id, lost_at, expires_at, private_details, photo_key, status) values ($1, 'Wallet', 'WALLET', 'secret story', $2, ${UTC_NOW}, ${UTC_NOW} + ${D(5)}, 'v1:x', 'uploads/u/a.jpg', 'ACTIVE') returning id`,
            [ids.student, ids.loc],
          )
        ).id;
      const stale = await lost();
      await pool.query(`update "LostItem" set expires_at = ${UTC_NOW} - ${D(1)} where id = $1`, [stale]);
      const closedOld = await lost();
      await pool.query(`update "LostItem" set status = 'CLOSED' where id = $1`, [closedOld]);
      await age('LostItem', closedOld, 'updated_at', 91);
      const closedNew = await lost();
      await pool.query(`update "LostItem" set status = 'CLOSED' where id = $1`, [closedNew]);
      await age('LostItem', closedNew, 'updated_at', 30);

      const cust = await found({ status: 'TRANSFERRED_TO_ADMIN' });
      await pool.query(`update "FoundItem" set photo_keys = '{uploads/u/b.jpg,uploads/u/b2.jpg}', private_details = 'v1:y' where id = $1`, [
        cust,
      ]);
      const cr = (await one(`insert into "AdministrationCustody"(found_item_id) values ($1) returning id`, [cust])).id;
      await age('AdministrationCustody', cr, 'transferred_at', 366);
      const done = await claim(await found({ status: 'RETURNED' }), 'COMPLETED', {
        cols: 'evidence_keys, verification_answers, handover_confirmed_at',
        vals: `'{uploads/u/c.pdf}', '{"qa":[1]}'::jsonb, ${UTC_NOW} - ${D(181)}`,
      });
      await pool.query(
        `insert into "AuditLog"(action, entity_type, entity_id, created_at) values ('OLD','X','1', ${UTC_NOW} - ${D(800)}), ('RECENT','X','2', ${UTC_NOW})`,
      );

      const s = (await one('select public.run_retention() as r')).r;
      expect(s).toMatchObject({
        autoClosed: 1,
        lostAnonymized: 1,
        claimsAnonymized: 1,
        foundAnonymized: 1,
        auditDeleted: 1,
        filesQueued: 4,
      });
      expect((await one('select status from "LostItem" where id = $1', [stale])).status).toBe('CLOSED');
      expect(await notes('REPORT_EXPIRED')).toHaveLength(1);
      expect(
        await one('select name, description, private_details, photo_key, category::text, status::text from "LostItem" where id = $1', [
          closedOld,
        ]),
      ).toEqual({
        name: '[deleted]',
        description: '[deleted]',
        private_details: null,
        photo_key: null,
        category: 'WALLET',
        status: 'CLOSED',
      });
      expect((await one('select description from "LostItem" where id = $1', [closedNew])).description).toBe('secret story');
      expect(
        await one('select public_description, private_details, photo_keys, status::text from "FoundItem" where id = $1', [cust]),
      ).toEqual({ public_description: '[deleted]', private_details: null, photo_keys: [], status: 'TRANSFERRED_TO_ADMIN' });
      expect(await one('select verification_answers, evidence_keys from "OwnershipClaim" where id = $1', [done])).toEqual({
        verification_answers: {},
        evidence_keys: [],
      });
      expect((await q('select action from "AuditLog" where action in ($1,$2)', ['OLD', 'RECENT'])).map((a) => a.action)).toEqual([
        'RECENT',
      ]);

      const queued = await q('select msg from pgmq.stub_messages where queue = $1', ['file_deletions']);
      const byBucket = Object.fromEntries(queued.map((m) => [m.msg.bucket, m.msg.paths.sort()]));
      expect(byBucket).toEqual({
        'item-photos': ['uploads/u/a.jpg', 'uploads/u/b.jpg', 'uploads/u/b2.jpg'],
        'claim-evidence': ['uploads/u/c.pdf'],
      });

      expect(await one('select public.run_retention() as r').then((x) => x.r)).toMatchObject({
        lostAnonymized: 0,
        claimsAnonymized: 0,
        foundAnonymized: 0,
        filesQueued: 0,
      });
      expect(await q('select 1 from pgmq.stub_messages')).toHaveLength(2); // nothing queued twice
    });
    it('splits big deletions into messages of at most 100 paths', async () => {
      const paths = Array.from({ length: 250 }, (_, i) => `uploads/u/${i}.jpg`);
      expect((await one('select public.job_enqueue_file_deletions($1, $2) as n', ['item-photos', paths])).n).toBe(3);
      expect((await q("select jsonb_array_length(msg->'paths') as n from pgmq.stub_messages order by id")).map((r) => r.n)).toEqual([
        100, 100, 50,
      ]);
    });
  });
});
