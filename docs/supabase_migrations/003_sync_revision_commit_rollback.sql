-- Rollback for 003_sync_revision_commit.sql.
--
-- Learning data rows are not touched. After rollback, app builds that use
-- commit_sync_changes stop pushing and report that a server update is required;
-- older app builds keep syncing through direct upserts.

drop function if exists public.commit_sync_changes(
  uuid, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, boolean
);

drop trigger if exists bump_sync_revision_user_settings on public.user_settings;
drop trigger if exists bump_sync_revision_user_word_progress on public.user_word_progress;
drop trigger if exists bump_sync_revision_user_language_stats on public.user_language_stats;
drop trigger if exists bump_sync_revision_user_attendance on public.user_attendance;

drop function if exists public.bump_sync_revision_for_direct_write();

alter table public.sync_meta
  drop column if exists last_writer_device_id,
  drop column if exists revision;
