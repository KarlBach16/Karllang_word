-- KarlLang sync revision guard (audit 2026-09-23: A01/A03).
--
-- Adds a per-user server revision and an atomic commit RPC so a device can only
-- write learning data when it has seen the latest server state.
--
-- Compatibility:
-- - Existing tables, grants and RLS policies are unchanged. Older app builds that
--   upsert rows directly keep working; triggers bump the revision for those writes
--   so newer builds notice them and stop auto-pushing over them.
-- - Newer app builds require this migration. Without it they report that a server
--   update is required and do not push (local study keeps working).
-- - Rollback: docs/supabase_migrations/003_sync_revision_commit_rollback.sql.
--
-- Apply order: run this migration before shipping an app build that calls
-- commit_sync_changes.

alter table public.sync_meta
  add column if not exists revision bigint not null default 0,
  add column if not exists last_writer_device_id text;

-- Direct row writes (older app builds) advance the revision. Writes made through
-- commit_sync_changes set karllang.sync_commit and bump the revision once instead.
create or replace function public.bump_sync_revision_for_direct_write()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('karllang.sync_commit', true), '') = 'on' then
    return null;
  end if;

  update public.sync_meta
  set revision = revision + 1
  where user_id = new.user_id;

  return null;
end;
$$;

drop trigger if exists bump_sync_revision_user_settings on public.user_settings;
create trigger bump_sync_revision_user_settings
after insert or update on public.user_settings
for each row
execute function public.bump_sync_revision_for_direct_write();

drop trigger if exists bump_sync_revision_user_word_progress on public.user_word_progress;
create trigger bump_sync_revision_user_word_progress
after insert or update on public.user_word_progress
for each row
execute function public.bump_sync_revision_for_direct_write();

drop trigger if exists bump_sync_revision_user_language_stats on public.user_language_stats;
create trigger bump_sync_revision_user_language_stats
after insert or update on public.user_language_stats
for each row
execute function public.bump_sync_revision_for_direct_write();

drop trigger if exists bump_sync_revision_user_attendance on public.user_attendance;
create trigger bump_sync_revision_user_attendance
after insert on public.user_attendance
for each row
execute function public.bump_sync_revision_for_direct_write();

-- Atomically check the caller's expected revision and apply one batch of rows.
-- Returns {"status":"committed","revision":n}, {"status":"conflict","revision":n}
-- or {"status":"user_mismatch"}. Rows are upserted; nothing is deleted.
create or replace function public.commit_sync_changes(
  p_user_id uuid,
  p_expected_revision bigint,
  p_device_id text,
  p_settings jsonb default null,
  p_word_progress jsonb default '[]'::jsonb,
  p_language_stats jsonb default '[]'::jsonb,
  p_attendance jsonb default '[]'::jsonb,
  p_mark_first_migration boolean default false,
  p_final boolean default true
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_revision bigint;
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'commit_sync_changes requires an authenticated user'
      using errcode = '28000';
  end if;

  -- The client names the account it built this batch for. A session that changed
  -- between building and sending must not write one account's rows into another.
  if p_user_id is distinct from v_uid then
    return jsonb_build_object('status', 'user_mismatch');
  end if;

  insert into public.sync_meta (user_id, schema_version)
  values (v_uid, 1)
  on conflict (user_id) do nothing;

  select revision into v_revision
  from public.sync_meta
  where user_id = v_uid
  for update;

  if p_expected_revision is distinct from v_revision then
    return jsonb_build_object('status', 'conflict', 'revision', v_revision);
  end if;

  perform set_config('karllang.sync_commit', 'on', true);

  if p_settings is not null then
    insert into public.user_settings (
      user_id, ui_lang, study_lang, mode, goal_typing, goal_card,
      new_word_cefr, new_word_category, sound_enabled, haptic_enabled,
      reminder_enabled, reminder_time
    )
    select
      v_uid, s.ui_lang, s.study_lang, s.mode, s.goal_typing, s.goal_card,
      s.new_word_cefr, s.new_word_category, s.sound_enabled, s.haptic_enabled,
      s.reminder_enabled, s.reminder_time
    from jsonb_populate_record(null::public.user_settings, p_settings) as s
    on conflict (user_id) do update set
      ui_lang = excluded.ui_lang,
      study_lang = excluded.study_lang,
      mode = excluded.mode,
      goal_typing = excluded.goal_typing,
      goal_card = excluded.goal_card,
      new_word_cefr = excluded.new_word_cefr,
      new_word_category = excluded.new_word_category,
      sound_enabled = excluded.sound_enabled,
      haptic_enabled = excluded.haptic_enabled,
      reminder_enabled = excluded.reminder_enabled,
      reminder_time = excluded.reminder_time;
  end if;

  insert into public.user_word_progress (
    user_id, study_lang, word_id, srs_level, last_reviewed, next_due, is_new,
    bookmarked, wrong_attempts, hard_count, last_wrong_at, last_hard_at,
    total_views
  )
  select
    v_uid, r.study_lang, r.word_id, r.srs_level, r.last_reviewed, r.next_due,
    r.is_new, r.bookmarked, r.wrong_attempts, r.hard_count, r.last_wrong_at,
    r.last_hard_at, r.total_views
  from jsonb_populate_recordset(
    null::public.user_word_progress,
    coalesce(p_word_progress, '[]'::jsonb)
  ) as r
  on conflict (user_id, study_lang, word_id) do update set
    srs_level = excluded.srs_level,
    last_reviewed = excluded.last_reviewed,
    next_due = excluded.next_due,
    is_new = excluded.is_new,
    bookmarked = excluded.bookmarked,
    wrong_attempts = excluded.wrong_attempts,
    hard_count = excluded.hard_count,
    last_wrong_at = excluded.last_wrong_at,
    last_hard_at = excluded.last_hard_at,
    total_views = excluded.total_views;

  insert into public.user_language_stats (
    user_id, study_lang, total_reviewed, new_learned, last_studied_at
  )
  select v_uid, r.study_lang, r.total_reviewed, r.new_learned, r.last_studied_at
  from jsonb_populate_recordset(
    null::public.user_language_stats,
    coalesce(p_language_stats, '[]'::jsonb)
  ) as r
  on conflict (user_id, study_lang) do update set
    total_reviewed = excluded.total_reviewed,
    new_learned = excluded.new_learned,
    last_studied_at = excluded.last_studied_at;

  insert into public.user_attendance (user_id, date_key)
  select v_uid, r.date_key
  from jsonb_populate_recordset(
    null::public.user_attendance,
    coalesce(p_attendance, '[]'::jsonb)
  ) as r
  on conflict (user_id, date_key) do nothing;

  update public.sync_meta
  set
    revision = v_revision + 1,
    last_writer_device_id = p_device_id,
    last_push_at = case when p_final then v_now else last_push_at end,
    first_migration_completed =
      first_migration_completed or (p_final and p_mark_first_migration),
    first_migration_completed_at = case
      when p_final and p_mark_first_migration and not first_migration_completed
        then v_now
      else first_migration_completed_at
    end,
    last_local_migration_at = case
      when p_final and p_mark_first_migration then v_now
      else last_local_migration_at
    end
  where user_id = v_uid;

  perform set_config('karllang.sync_commit', 'off', true);

  return jsonb_build_object('status', 'committed', 'revision', v_revision + 1);
end;
$$;

-- Supabase's default privileges grant EXECUTE on new public functions to anon
-- directly, so anon is revoked explicitly as well as public.
revoke all on function public.commit_sync_changes(
  uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, boolean
) from public, anon;

grant execute on function public.commit_sync_changes(
  uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, boolean
) to authenticated;
