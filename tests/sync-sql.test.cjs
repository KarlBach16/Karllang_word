// SQL-level checks for docs/supabase_migrations/003_sync_revision_commit.sql.

const test = require("node:test");
const assert = require("node:assert/strict");
const { asUser, createTestDatabase, createUser, readSql } = require("./helpers/pg-supabase.cjs");

const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";

function commit(tx, params) {
  return tx
    .query(
      `select public.commit_sync_changes(
         p_user_id => $1, p_expected_revision => $2, p_device_id => 'test',
         p_word_progress => $3::jsonb) as result`,
      [params.userId, params.expected, JSON.stringify(params.rows || [])],
    )
    .then((result) => result.rows[0].result);
}

const wordRow = (wordId, wrong) => ({
  study_lang: "de",
  word_id: wordId,
  srs_level: 1,
  last_reviewed: 1,
  next_due: 2,
  is_new: false,
  bookmarked: false,
  wrong_attempts: wrong,
  hard_count: 0,
  last_wrong_at: 0,
  last_hard_at: 0,
  total_views: 1,
});

test("commits advance the revision once per call and reject stale revisions", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);

  const first = await asUser(db, USER_A, (tx) =>
    commit(tx, { userId: USER_A, expected: 0, rows: [wordRow("1", 1), wordRow("2", 1)] }),
  );
  assert.deepEqual(first, { status: "committed", revision: 1 });

  const stale = await asUser(db, USER_A, (tx) =>
    commit(tx, { userId: USER_A, expected: 0, rows: [wordRow("1", 99)] }),
  );
  assert.deepEqual(stale, { status: "conflict", revision: 1 });

  const row = await db.query("select wrong_attempts from public.user_word_progress where word_id = '1'");
  assert.equal(row.rows[0].wrong_attempts, 1);
});

test("a batch naming another account is refused", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createUser(db, USER_B);

  const result = await asUser(db, USER_B, (tx) =>
    commit(tx, { userId: USER_A, expected: 0, rows: [wordRow("1", 1)] }),
  );
  assert.deepEqual(result, { status: "user_mismatch" });
  const count = await db.query("select count(*)::int as n from public.user_word_progress");
  assert.equal(count.rows[0].n, 0);
});

test("a failing row rolls back the whole batch, revision included", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);

  const bad = { ...wordRow("2", 1), srs_level: 9 };
  await assert.rejects(
    asUser(db, USER_A, (tx) => commit(tx, { userId: USER_A, expected: 0, rows: [wordRow("1", 1), bad] })),
  );
  const count = await db.query("select count(*)::int as n from public.user_word_progress");
  assert.equal(count.rows[0].n, 0);
  const meta = await db.query("select revision from public.sync_meta where user_id = $1", [USER_A]);
  assert.equal(meta.rows[0]?.revision ?? 0, 0);
});

test("direct writes from older app builds bump the revision", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await asUser(db, USER_A, (tx) => commit(tx, { userId: USER_A, expected: 0, rows: [wordRow("1", 1)] }));

  await asUser(db, USER_A, (tx) =>
    tx.query(
      `insert into public.user_word_progress (user_id, study_lang, word_id) values ($1, 'de', '2'), ($1, 'de', '3')`,
      [USER_A],
    ),
  );
  const meta = await db.query("select revision from public.sync_meta where user_id = $1", [USER_A]);
  assert.equal(meta.rows[0].revision, 3);
});

test("anonymous callers cannot execute the commit function", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec("set local role anon");
      await commit(tx, { userId: USER_A, expected: 0 });
    }),
    /permission denied/,
  );
});

test("rollback removes the revision objects and keeps learning rows", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await asUser(db, USER_A, (tx) => commit(tx, { userId: USER_A, expected: 0, rows: [wordRow("1", 4)] }));

  await db.exec(readSql("docs/supabase_migrations/003_sync_revision_commit_rollback.sql"));

  const row = await db.query("select wrong_attempts from public.user_word_progress where user_id = $1", [USER_A]);
  assert.equal(row.rows[0].wrong_attempts, 4);
  const columns = await db.query(
    "select column_name from information_schema.columns where table_name = 'sync_meta' and column_name = 'revision'",
  );
  assert.equal(columns.rows.length, 0);
  // Older builds' direct upserts keep working after rollback.
  await asUser(db, USER_A, (tx) =>
    tx.query(
      `insert into public.user_word_progress (user_id, study_lang, word_id, wrong_attempts) values ($1, 'de', '1', 5)
       on conflict (user_id, study_lang, word_id) do update set wrong_attempts = excluded.wrong_attempts`,
      [USER_A],
    ),
  );
  // Re-applying the migration after a rollback also works.
  await db.exec(readSql("docs/supabase_migrations/003_sync_revision_commit.sql"));
});
