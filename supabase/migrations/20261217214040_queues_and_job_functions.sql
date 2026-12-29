-- Background jobs that only need the database run as SQL functions, started by pg_cron (next migration).
-- They replace the BullMQ jobs CHECK_CUSTODY_DEADLINES and ANONYMIZE_EXPIRED (backend/src/services/custody.service.js,
-- backend/src/jobs/anonymizeExpired.js). Rules ported 1:1; see supabase/README for the decision table.
--
-- NOTE: "timestamp(3) without time zone" columns hold UTC (Prisma writes UTC), so every comparison uses
-- (now() at time zone 'utc') and never plain now().

-- ---------------------------------------------------------------- queues (Supabase Queues = pgmq)
select pgmq.create('file_deletions');       -- storage paths waiting to be deleted through the Storage API
select pgmq.create('file_deletions_dlq');   -- messages that failed 3 times (dead-letter queue)

-- ---------------------------------------------------------------- small helpers (not callable by the public API roles)
create or replace function public.job_notify(p_user_id text, p_type text, p_title text, p_body text, p_link text default null)
returns void language sql set search_path = public, pg_temp as $$
  insert into "Notification"(user_id, type, title, body, link) values (p_user_id, p_type, p_title, p_body, p_link);
$$;

create or replace function public.job_notify_admins(p_type text, p_title text, p_body text, p_link text default null)
returns void language sql set search_path = public, pg_temp as $$
  insert into "Notification"(user_id, type, title, body, link)
  select id, p_type, p_title, p_body, p_link from "User" where 'ADMIN'::"Role" = any (roles) and is_active;
$$;

create or replace function public.job_audit(p_action text, p_entity_type text, p_entity_id text, p_old jsonb default null, p_new jsonb default null)
returns void language sql set search_path = public, pg_temp as $$
  insert into "AuditLog"(actor_id, action, entity_type, entity_id, old_value, new_value) values (null, p_action, p_entity_type, p_entity_id, p_old, p_new);
$$;

-- Live notifications: every new row tells listeners (the Express SSE endpoint) who got something.
create or replace function public.notify_new_notification() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  perform pg_notify('new_notification', json_build_object('id', new.id, 'user_id', new.user_id)::text);
  return new;
end $$;
drop trigger if exists "Notification_notify_insert" on "Notification";
create trigger "Notification_notify_insert" after insert on "Notification" for each row execute function public.notify_new_notification();

-- Puts storage paths on the deletion queue, 100 per message (the Storage API removes up to 1000 per call).
create or replace function public.job_enqueue_file_deletions(p_bucket text, p_paths text[]) returns int
language plpgsql set search_path = public, pg_temp as $$
declare i int := 1; n int := coalesce(cardinality(p_paths), 0); messages int := 0;
begin
  while i <= n loop
    perform pgmq.send('file_deletions', jsonb_build_object('bucket', p_bucket, 'paths', to_jsonb(p_paths[i:i + 99])));
    i := i + 100; messages := messages + 1;
  end loop;
  return messages;
end $$;

-- ---------------------------------------------------------------- 7-day transfer job (every 30 minutes)
create or replace function public.run_custody_check() returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  v_now timestamp(3) := (now() at time zone 'utc');
  v_started timestamptz := clock_timestamp();
  r record; n int; v_action text; v_summary jsonb;
  v_checked int := 0; v_transferred int := 0; v_flagged int := 0; v_extended int := 0; v_skipped int := 0; v_failed int := 0;
  v_warned int := 0; v_stale int := 0;
begin
  for r in
    select f.id, f.user_id, f.name, f.status,
           coalesce(array_agg(c.status) filter (where c.id is not null), '{}'::"ClaimStatus"[]) as claims
      from "FoundItem" f left join "OwnershipClaim" c on c.found_item_id = f.id
     where f.custody_deadline <= v_now and f.status in ('ACTIVE', 'PENDING_CLAIM')
     group by f.id
  loop
    v_checked := v_checked + 1;
    v_action := case
      when 'APPROVED'::"ClaimStatus" = any (r.claims) then 'EXTEND'                                                   -- approved, handover pending
      when r.claims && array['PENDING', 'UNDER_REVIEW', 'DISPUTED']::"ClaimStatus"[] or r.status = 'PENDING_CLAIM' then 'FLAG'
      when r.status = 'ACTIVE' then 'TRANSFER'
      else 'NONE' end;
    begin  -- one failing item must not stop the others
      if v_action = 'TRANSFER' then
        -- idempotency guard: found_item_id is UNIQUE, a second insert for the same item does nothing
        insert into "AdministrationCustody"(found_item_id, custody_notes, status) values (r.id, 'Auto-transferred at deadline', 'HELD') on conflict (found_item_id) do nothing;
        get diagnostics n = row_count;
        if n = 0 then
          raise warning 'custody: % already has a custody record, skipping', r.id;
          v_skipped := v_skipped + 1;
        else
          update "FoundItem" set status = 'TRANSFERRED_TO_ADMIN', updated_at = v_now where id = r.id and status = 'ACTIVE';
          perform job_audit('ITEM_AUTO_TRANSFERRED', 'FoundItem', r.id, jsonb_build_object('status', 'ACTIVE'), jsonb_build_object('status', 'TRANSFERRED_TO_ADMIN'));
          perform job_notify(r.user_id, 'ITEM_TRANSFERRED', 'Your found item went to the admin office', format('The 7-day period ended, so "%s" is now held by the admin office.', r.name), '/finder');
          perform job_notify_admins('ITEM_TRANSFERRED', 'New item in custody', format('"%s" needs custody processing.', r.name), '/admin');
          v_transferred := v_transferred + 1;
        end if;
      elsif v_action = 'FLAG' then
        update "FoundItem" set status = 'PENDING_ADMIN_DECISION', updated_at = v_now where id = r.id;
        perform job_audit('ITEM_FLAGGED_PENDING_ADMIN_DECISION', 'FoundItem', r.id, jsonb_build_object('status', r.status), jsonb_build_object('status', 'PENDING_ADMIN_DECISION'));
        perform job_notify_admins('ITEM_NEEDS_DECISION', 'Deadline passed with an open claim', format('"%s" reached its deadline while a claim is open. Not auto-transferred.', r.name), '/admin');
        v_flagged := v_flagged + 1;
      elsif v_action = 'EXTEND' then
        update "FoundItem" set custody_deadline = v_now + interval '48 hours', updated_at = v_now where id = r.id;
        perform job_audit('DEADLINE_EXTENDED_PENDING_HANDOVER', 'FoundItem', r.id, null, jsonb_build_object('custody_deadline', v_now + interval '48 hours'));
        perform job_notify_admins('HANDOVER_PENDING', 'Approved handover not completed', format('"%s" passed its deadline with an approved claim. Deadline extended 48h.', r.name), '/admin');
        v_extended := v_extended + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'custody: item % failed: %', r.id, sqlerrm;
      perform job_audit('CUSTODY_ITEM_FAILED', 'FoundItem', r.id, null, jsonb_build_object('error', sqlerrm));
    end;
  end loop;

  -- one 48-hour warning per item
  for r in select id, user_id, name from "FoundItem"
            where status = 'ACTIVE' and deadline_warning_sent_at is null and custody_deadline > v_now and custody_deadline <= v_now + interval '48 hours' loop
    perform job_notify(r.user_id, 'DEADLINE_WARNING', 'Deadline in under 48 hours', format('"%s" will move to the admin office soon. You can request a 48-hour extension.', r.name), '/finder');
    update "FoundItem" set deadline_warning_sent_at = v_now, updated_at = v_now where id = r.id;
    v_warned := v_warned + 1;
  end loop;

  -- approved but not handed over within 48 hours: alert the admins once
  for r in select c.id, i.name from "OwnershipClaim" c join "FoundItem" i on i.id = c.found_item_id
            where c.status = 'APPROVED' and c.handover_alert_sent_at is null and c.reviewed_at <= v_now - interval '48 hours' loop
    perform job_notify_admins('HANDOVER_OVERDUE', 'Handover not confirmed', format('The approved claim on "%s" has had no handover confirmation for 48 hours.', r.name), '/admin');
    update "OwnershipClaim" set handover_alert_sent_at = v_now, updated_at = v_now where id = r.id;
    v_stale := v_stale + 1;
  end loop;

  v_summary := jsonb_build_object('checked', v_checked, 'transferred', v_transferred, 'flagged', v_flagged, 'extended', v_extended, 'skipped', v_skipped,
                                  'failed', v_failed, 'warned', v_warned, 'staleHandovers', v_stale,
                                  'ms', round(extract(epoch from clock_timestamp() - v_started) * 1000));
  perform job_audit('JOB_RUN', 'Job', 'CHECK_CUSTODY_DEADLINES', null, v_summary);
  return v_summary;
exception when others then
  -- everything above is rolled back; leave a trace so failures are never silent
  perform job_audit('JOB_FAILED', 'Job', 'CHECK_CUSTODY_DEADLINES', null, jsonb_build_object('error', sqlerrm));
  return jsonb_build_object('error', sqlerrm);
end $$;

-- ---------------------------------------------------------------- nightly retention / anonymisation
create or replace function public.run_retention() returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  v_now timestamp(3) := (now() at time zone 'utc');
  r record; n int; v_ids text[]; v_photos text[] := '{}'; v_evidence text[] := '{}'; v_keys text[]; v_summary jsonb;
  v_auto_closed int := 0; v_lost int := 0; v_claims int := 0; v_found int := 0; v_audit int := 0; v_messages int := 0;
begin
  -- active reports older than 90 days: auto-close and tell the owner
  for r in select id, user_id, name from "LostItem" where status = 'ACTIVE' and expires_at <= v_now loop
    update "LostItem" set status = 'CLOSED', updated_at = v_now where id = r.id;
    perform job_notify(r.user_id, 'REPORT_EXPIRED', 'Your lost report expired', format('"%s" was closed after 90 days. You can submit a new report if you are still looking.', r.name), '/my-reports');
    v_auto_closed := v_auto_closed + 1;
  end loop;

  -- closed / recovered lost reports, 90 days after closure
  select array_agg(id) into v_ids from "LostItem" where status in ('CLOSED', 'RECOVERED') and updated_at <= v_now - interval '90 days' and description <> '[deleted]';
  if v_ids is not null then
    select coalesce(array_agg(photo_key) filter (where photo_key is not null), '{}') into v_keys from "LostItem" where id = any (v_ids);
    v_photos := v_photos || v_keys;
    update "LostItem" set name = '[deleted]', description = '[deleted]', brand = null, private_details = null, photo_key = null, embedding = null, updated_at = v_now where id = any (v_ids);
    delete from "Recommendation" where lost_item_id = any (v_ids);
    v_lost := cardinality(v_ids);
  end if;

  -- completed claims, 180 days after completion
  select array_agg(id) into v_ids from "OwnershipClaim"
   where status = 'COMPLETED' and handover_confirmed_at <= v_now - interval '180 days'
     and (cardinality(evidence_keys) > 0 or verification_answers <> '{}'::jsonb or admin_notes is not null);
  if v_ids is not null then
    select coalesce(array_agg(k), '{}') into v_keys from "OwnershipClaim" c, unnest(c.evidence_keys) k where c.id = any (v_ids);
    v_evidence := v_evidence || v_keys;
    update "OwnershipClaim" set verification_answers = '{}'::jsonb, evidence_keys = '{}', admin_notes = null, updated_at = v_now where id = any (v_ids);
    v_claims := cardinality(v_ids);
  end if;

  -- found items: 365 days after transfer to admin custody, or 180 days after being returned
  select array_agg(f.id) into v_ids from "FoundItem" f
   where f.public_description <> '[deleted]'
     and ((f.status = 'TRANSFERRED_TO_ADMIN' and exists (select 1 from "AdministrationCustody" a where a.found_item_id = f.id and a.transferred_at <= v_now - interval '365 days'))
       or (f.status = 'RETURNED' and f.updated_at <= v_now - interval '180 days'));
  if v_ids is not null then
    select coalesce(array_agg(k), '{}') into v_keys from "FoundItem" f, unnest(f.photo_keys) k where f.id = any (v_ids);
    v_photos := v_photos || v_keys;
    update "FoundItem" set name = '[deleted]', public_description = '[deleted]', brand = null, private_details = null, photo_keys = '{}', embedding = null, updated_at = v_now where id = any (v_ids);
    delete from "Recommendation" where found_item_id = any (v_ids);
    v_found := cardinality(v_ids);
  end if;

  -- audit logs are kept for 2 years
  delete from "AuditLog" where created_at <= v_now - interval '2 years';
  get diagnostics v_audit = row_count;

  -- files are removed by the Edge Function that consumes this queue (SQL cannot delete the files themselves)
  v_messages := job_enqueue_file_deletions('item-photos', v_photos) + job_enqueue_file_deletions('claim-evidence', v_evidence);

  v_summary := jsonb_build_object('autoClosed', v_auto_closed, 'lostAnonymized', v_lost, 'claimsAnonymized', v_claims, 'foundAnonymized', v_found,
                                  'auditDeleted', v_audit, 'filesQueued', cardinality(v_photos) + cardinality(v_evidence));
  perform job_audit('JOB_RUN', 'Job', 'ANONYMIZE_EXPIRED', null, v_summary);
  return v_summary;
exception when others then
  perform job_audit('JOB_FAILED', 'Job', 'ANONYMIZE_EXPIRED', null, jsonb_build_object('error', sqlerrm));
  return jsonb_build_object('error', sqlerrm);
end $$;

-- ---------------------------------------------------------------- nobody but the database owner (and the cron scheduler it runs) may call these
revoke all on function public.job_notify(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.job_notify_admins(text, text, text, text) from public, anon, authenticated;
revoke all on function public.job_audit(text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.notify_new_notification() from public, anon, authenticated;
revoke all on function public.job_enqueue_file_deletions(text, text[]) from public, anon, authenticated;
revoke all on function public.run_custody_check() from public, anon, authenticated;
revoke all on function public.run_retention() from public, anon, authenticated;
