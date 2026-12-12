// Regression tests for sync data protection (audit 2026-09-23: A01, A02, A03, A07).
// Real app scripts run in a VM against PGlite with the real schema + migrations.

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAppContext, createMemoryStorage } = require("./helpers/app-context.cjs");
const {
  PgSupabaseClient,
  asUser,
  createTestDatabase,
  createUser,
} = require("./helpers/pg-supabase.cjs");

const USER_A = "00000000-0000-4000-8000-00000000000a";
const USER_B = "00000000-0000-4000-8000-00000000000b";

async function createDevice(db, { storage } = {}) {
  const client = new PgSupabaseClient(db);
  const app = createAppContext({ client, storage });
  app.run("loadSettings()");
  await app.drive(app.run("initAuth()"));
  return app;
}

async function signIn(app, userId) {
  app.client.signIn(userId);
  await app.drive();
}

async function signOut(app) {
  await app.drive(app.run("signOut()"));
}

// Mirrors a study answer: word stats + SRS state through the app's own writers.
function studyWord(app, wordId, { wrongAttempts, level = 1 } = {}) {
  app.context.__studyArgs = { wordId: String(wordId), wrongAttempts, level };
  app.run(`(() => {
    const { wordId, wrongAttempts, level } = __studyArgs;
    setWordStatsById(wordId, (s) => ({
      ...s,
      level,
      wrongAttempts: typeof wrongAttempts === "number" ? wrongAttempts : s.wrongAttempts,
      totalViews: (s.totalViews || 0) + 1,
    }));
    saveWordState({ id: wordId, level, lastReviewed: 20000, nextDue: 20001, isNew: false });
  })()`);
}

function seedLocalWords(app, count, { prefix = "w", wrongAttempts = 1 } = {}) {
  app.context.__seed = { count, prefix, wrongAttempts };
  app.run(`(() => {
    const { count, prefix, wrongAttempts } = __seed;
    const stats = {};
    for (let i = 0; i < count; i += 1) {
      const id = prefix + String(i).padStart(5, "0");
      stats[id] = { level: 1, wrongAttempts, hardCount: 0, bookmarked: false, lastWrongAt: 0, lastHardAt: 0, totalViews: 1 };
      localStorage.setItem(getSrsKey(id, "de"), JSON.stringify({ level: 1, lastReviewed: 20000, nextDue: 20001, isNew: false }));
    }
    localStorage.setItem(STORAGE_KEYS.WORD_STATS, JSON.stringify({ de: stats }));
  })()`);
}

async function serverWord(db, userId, wordId) {
  const result = await db.query(
    "select * from public.user_word_progress where user_id = $1 and word_id = $2",
    [userId, wordId],
  );
  return result.rows[0] || null;
}

async function serverCount(db, table, userId) {
  const result = await db.query(`select count(*)::int as n from public.${table} where user_id = $1`, [userId]);
  return result.rows[0].n;
}

async function serverRevision(db, userId) {
  const result = await db.query("select revision from public.sync_meta where user_id = $1", [userId]);
  return result.rows[0]?.revision ?? null;
}

function syncState(app) {
  return app.run("loadSyncState()");
}

function statusKey(app) {
  return app.run("SYNC_STATUS_KEY");
}

function choiceKind(app) {
  return app.run("FIRST_SYNC_CHOICE && FIRST_SYNC_CHOICE.kind");
}

function rpcCalls(app) {
  return app.client.calls.filter((call) => call.kind === "rpc");
}

// Device linked to `userId` with `words` words uploaded through the first-sync choice.
async function createLinkedDevice(db, userId, { words = 1, wrongAttempts = 2 } = {}) {
  const app = await createDevice(db);
  seedLocalWords(app, words, { wrongAttempts });
  await signIn(app, userId);
  assert.equal(choiceKind(app), "first", "first-sync choice expected");
  await app.drive(app.DOM.accountSyncUploadBtn.click());
  assert.equal(syncState(app).ownerUserId, userId);
  return app;
}

async function createDownloadedDevice(db, userId) {
  const app = await createDevice(db);
  await signIn(app, userId);
  await app.drive(app.DOM.accountSyncDownloadBtn.click());
  assert.equal(syncState(app).ownerUserId, userId);
  return app;
}

test("check sync keeps newer server progress instead of uploading stale data (A01)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);

  const phone = await createLinkedDevice(db, USER_A, { words: 1, wrongAttempts: 2 });
  const tablet = await createDownloadedDevice(db, USER_A);

  studyWord(phone, "w00000", { wrongAttempts: 9 });
  await phone.drive();
  assert.equal((await serverWord(db, USER_A, "w00000")).wrong_attempts, 9);

  const callsBefore = rpcCalls(tablet).length;
  await tablet.drive(tablet.run("runManualRemoteSyncCheck()"));

  assert.equal((await serverWord(db, USER_A, "w00000")).wrong_attempts, 9);
  assert.equal(rpcCalls(tablet).length, callsBefore, "check must not upload");
  assert.equal(choiceKind(tablet), "remote_newer");
  assert.equal(tablet.DOM.accountSyncPanel.hidden, false);
  assert.equal(tablet.DOM.accountSyncCheckBtn.disabled, false);
});

test("settings-only change after another device's update does not overwrite server data (A01)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);

  const phone = await createLinkedDevice(db, USER_A, { words: 1, wrongAttempts: 2 });
  const tablet = await createDownloadedDevice(db, USER_A);

  studyWord(phone, "w00000", { wrongAttempts: 9 });
  await phone.drive();
  const revisionAfterPhone = await serverRevision(db, USER_A);

  tablet.run("SETTINGS.goalTyping = 20; saveSettings();");
  await tablet.drive();

  assert.equal((await serverWord(db, USER_A, "w00000")).wrong_attempts, 9);
  const settings = await db.query("select goal_typing from public.user_settings where user_id = $1", [USER_A]);
  assert.notEqual(settings.rows[0].goal_typing, 20, "stale device's settings must not be committed");
  assert.equal(await serverRevision(db, USER_A), revisionAfterPhone);
  assert.equal(choiceKind(tablet), "conflict");
  assert.ok(tablet.run("getSyncBlock()"), "auto push must stay blocked");

  // A later local change still does not push while the choice is pending.
  studyWord(tablet, "w00000", { wrongAttempts: 1 });
  await tablet.drive();
  assert.equal((await serverWord(db, USER_A, "w00000")).wrong_attempts, 9);
});

test("local changes on a device whose server copy is unchanged are pushed on check", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const phone = await createLinkedDevice(db, USER_A, { words: 1 });

  studyWord(phone, "w00000", { wrongAttempts: 5 });
  // Check before the auto-push timer fires: no false conflict, change is pushed.
  await phone.drive(phone.run("runManualRemoteSyncCheck()"));

  assert.equal((await serverWord(db, USER_A, "w00000")).wrong_attempts, 5);
  assert.equal(choiceKind(phone), null);
  assert.equal(statusKey(phone), "account.sync_up_to_date");
});

test("account A's local data is not uploaded to account B after switching (A03)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createUser(db, USER_B);

  const other = await createLinkedDevice(db, USER_B, { words: 1, wrongAttempts: 7 });
  await signOut(other);
  const bRowsBefore = await serverCount(db, "user_word_progress", USER_B);
  const bRevisionBefore = await serverRevision(db, USER_B);

  const device = await createDevice(db);
  seedLocalWords(device, 3, { prefix: "a", wrongAttempts: 4 });
  await signIn(device, USER_A);
  await device.drive(device.DOM.accountSyncUploadBtn.click());
  assert.equal(await serverCount(db, "user_word_progress", USER_A), 3);

  await signOut(device);
  assert.equal(device.storage.getItem("karllang_word_de_a00000") !== null, true, "sign-out keeps local data");

  await signIn(device, USER_B);
  studyWord(device, "a00001", { wrongAttempts: 6 });
  device.run("SETTINGS.goalTyping = 30; saveSettings();");
  await device.drive();

  assert.equal(await serverCount(db, "user_word_progress", USER_B), bRowsBefore);
  assert.equal(await serverRevision(db, USER_B), bRevisionBefore);
  assert.equal(await serverWord(db, USER_B, "a00000"), null);
  assert.equal(choiceKind(device), "other_account");
  assert.equal(
    rpcCalls(device).filter((call) => call.userId === USER_B).length,
    0,
    "no commit may run as B",
  );
});

test("a stale check result for the previous account is dropped after switching", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createUser(db, USER_B);
  await createLinkedDevice(db, USER_B, { words: 1 });

  const device = await createDevice(db);
  seedLocalWords(device, 2, { prefix: "a" });

  let held_seen = false;
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  device.client.gate = async (info) => {
    if (info.kind === "select" && info.table === "user_attendance" && device.client.sessionUserId === USER_A) {
      held_seen = true;
      await held;
    }
  };

  device.client.signIn(USER_A);
  await device.drive(undefined, { until: () => held_seen });
  // A's evaluation is now waiting on a read. Switch accounts before it returns.
  device.client.sessionUserId = null;
  device.client.emit("SIGNED_OUT");
  device.client.signIn(USER_B);
  device.client.gate = null;
  release();
  await device.drive();

  assert.equal(choiceKind(device), "unlinked", "only B's own evaluation is shown");
  assert.equal(device.run("getSyncBlock(" + JSON.stringify(USER_A) + ")"), null);
  const block = device.run("getSyncBlock()");
  assert.ok(!block || block.userId === USER_B);
  assert.equal(syncState(device).ownerUserId, null, "nothing linked implicitly");
});

test("a stale download for the previous account does not replace local data", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createUser(db, USER_B);
  await createLinkedDevice(db, USER_A, { words: 5, wrongAttempts: 3 });

  const device = await createDevice(db);
  await signIn(device, USER_A);
  seedLocalWords(device, 1, { prefix: "local", wrongAttempts: 1 });
  const before = device.storage.getItem("karllang_word_stats_v4");

  let heldSeen = false;
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  device.client.gate = async (info) => {
    if (info.kind === "select" && info.table === "user_word_progress") {
      heldSeen = true;
      await held;
    }
  };
  const download = device.DOM.accountSyncDownloadBtn.click();
  await device.drive(undefined, { until: () => heldSeen });
  device.client.sessionUserId = null;
  device.client.emit("SIGNED_OUT");
  device.client.gate = null;
  release();
  await device.drive(download);

  assert.equal(device.storage.getItem("karllang_word_stats_v4"), before);
  assert.equal(syncState(device).ownerUserId, null);
});

test("a push interrupted by an account switch sends no further batches", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createUser(db, USER_B);

  const device = await createDevice(db);
  seedLocalWords(device, 450, { prefix: "a" });
  await signIn(device, USER_A);

  let rpcSeen = 0;
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  device.client.gate = async (info) => {
    if (info.kind !== "rpc") return;
    rpcSeen += 1;
    if (rpcSeen === 2) await held;
  };
  const upload = device.DOM.accountSyncUploadBtn.click();
  await device.drive(undefined, { until: () => rpcSeen === 2 });

  device.client.signIn(USER_B);
  release();
  await device.drive(upload);

  // Batch 2 was built for A; the server refuses it under B's session.
  assert.equal(await serverCount(db, "user_word_progress", USER_B), 0);
  assert.equal(await serverCount(db, "user_word_progress", USER_A), 200);
  assert.equal(rpcSeen, 2, "batch 3 must not be sent");
});

test("backups exclude earlier backups and stay bounded across 10 restores (A02)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createLinkedDevice(db, USER_A, { words: 20 });

  const device = await createDevice(db);
  seedLocalWords(device, 5, { prefix: "local" });
  await signIn(device, USER_A);

  const sizes = [];
  for (let i = 0; i < 10; i += 1) {
    device.run("FIRST_SYNC_CHOICE = FIRST_SYNC_CHOICE || { kind: 'remote_newer', remoteRevision: 0 }");
    const summary = await device.drive(device.run("runFirstSyncDownload()"));
    assert.ok(summary && summary.backupKey, `restore ${i + 1} succeeded`);
    sizes.push(device.storage.getItem(summary.backupKey).length);
  }
  const backups = Object.keys(device.storage.snapshot()).filter((key) =>
    key.startsWith("karllang_sync_backup_"),
  );
  assert.ok(backups.length <= 3, `at most 3 backups kept (got ${backups.length})`);
  assert.ok(Math.max(...sizes.slice(1)) - Math.min(...sizes.slice(1)) < 200, `sizes stable: ${sizes}`);
  for (const key of backups) {
    const payload = JSON.parse(device.storage.getItem(key));
    assert.equal(
      Object.keys(payload.data).some((k) => k.startsWith("karllang_sync_backup_")),
      false,
      "no nested backups",
    );
  }
});

test("backup write failure leaves local data untouched and reports it (A02, A07)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createLinkedDevice(db, USER_A, { words: 3, wrongAttempts: 8 });

  const storage = createMemoryStorage();
  const device = await createDevice(db, { storage });
  seedLocalWords(device, 4, { prefix: "local", wrongAttempts: 1 });
  await signIn(device, USER_A);
  const before = storage.snapshot();

  storage.failWrite = (key) => key.startsWith("karllang_sync_backup_");
  await device.drive(device.DOM.accountSyncDownloadBtn.click());
  storage.failWrite = null;

  assert.deepEqual(storage.snapshot(), before);
  assert.equal(statusKey(device), "account.sync_storage_failed");
  assert.equal(device.DOM.accountSyncDownloadBtn.disabled, false);
  assert.equal(device.DOM.accountSyncPanel.hidden, false);
});

test("a write failure in the middle of applying cloud data restores the original (A02)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createLinkedDevice(db, USER_A, { words: 30, wrongAttempts: 8 });

  const storage = createMemoryStorage();
  const device = await createDevice(db, { storage });
  seedLocalWords(device, 4, { prefix: "local", wrongAttempts: 1 });
  device.run("SETTINGS.goalCard = 50; saveSettings();");
  await signIn(device, USER_A);
  const before = storage.snapshot();

  let srsWrites = 0;
  storage.failWrite = (key) => key.startsWith("karllang_word_de_") && ++srsWrites === 10;
  await device.drive(device.DOM.accountSyncDownloadBtn.click());
  storage.failWrite = null;

  const after = storage.snapshot();
  for (const key of Object.keys(after)) {
    if (key.startsWith("karllang_sync_backup_")) delete after[key];
  }
  const expected = { ...before };
  for (const key of Object.keys(expected)) {
    if (key.startsWith("karllang_sync_backup_")) delete expected[key];
  }
  assert.deepEqual(after, expected);
  assert.equal(device.run("SETTINGS.goalCard"), 50, "in-memory settings unchanged");
  assert.equal(statusKey(device), "account.sync_storage_failed");
  assert.equal(storage.getItem("karllang_sync_apply_journal_v1"), null);
});

test("an apply interrupted by a crash is rolled back on the next start (A02)", async () => {
  const storage = createMemoryStorage();
  const device = createAppContext({ storage });
  device.run("loadSettings()");
  seedLocalWords(device, 3, { prefix: "keep" });
  const before = storage.snapshot();

  // Simulate a crash after the backup + journal were written and some keys changed.
  const backupKey = device.run("backupCurrentLocalSyncData()");
  storage.setItem("karllang_sync_apply_journal_v1", JSON.stringify({ backupKey }));
  storage.removeItem("karllang_word_de_keep00001");
  storage.setItem("karllang_word_de_other", "{}");
  storage.setItem("karllang_word_stats_v4", "{}");

  const restarted = createAppContext({ storage });
  restarted.run("loadSettings()");

  const after = storage.snapshot();
  delete after[backupKey];
  assert.deepEqual(after, before);
});

test("manual retry resends all batches and automatic retry resumes the remaining rows (A07)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);

  const device = await createDevice(db);
  seedLocalWords(device, 450, { prefix: "a" });
  await signIn(device, USER_A);
  const revisionBefore = await serverRevision(db, USER_A);

  let rpcSeen = 0;
  device.client.gate = async (info) => {
    if (info.kind === "rpc" && ++rpcSeen === 2) throw new Error("network down");
  };
  await device.drive(device.DOM.accountSyncUploadBtn.click());

  assert.equal(await serverCount(db, "user_word_progress", USER_A), 200);
  assert.equal(await serverRevision(db, USER_A), revisionBefore + 1);
  assert.equal(statusKey(device), "account.sync_partial");
  assert.equal(device.DOM.accountSyncUploadBtn.disabled, false);
  assert.equal(device.DOM.accountSyncPanel.hidden, false, "choice stays open for retry");
  const meta = await db.query("select first_migration_completed from public.sync_meta where user_id = $1", [USER_A]);
  assert.equal(meta.rows[0].first_migration_completed, false, "partial upload is not complete");

  device.client.gate = null;
  const callsBefore = rpcCalls(device).length;
  await device.drive(device.DOM.accountSyncUploadBtn.click());

  assert.equal(await serverCount(db, "user_word_progress", USER_A), 450);
  const retried = rpcCalls(device).slice(callsBefore);
  assert.equal(retried.length, 3, "retry re-sends all rows of this explicit upload in 3 batches");
  assert.ok(retried.every((call) => call.params.p_word_progress.length <= 200));
  const metaAfter = await db.query("select first_migration_completed from public.sync_meta where user_id = $1", [USER_A]);
  assert.equal(metaAfter.rows[0].first_migration_completed, true);
  assert.equal(device.DOM.accountSyncPanel.hidden, true);

  // An auto push after a failed batch sends only rows not yet committed.
  let autoSeen = 0;
  device.client.gate = async (info) => {
    if (info.kind === "rpc" && ++autoSeen === 2) throw new Error("network down");
  };
  device.run(`(() => {
    const all = JSON.parse(localStorage.getItem(STORAGE_KEYS.WORD_STATS));
    Object.keys(all.de).slice(0, 250).forEach((id) => { all.de[id].wrongAttempts = 42; });
    localStorage.setItem(STORAGE_KEYS.WORD_STATS, JSON.stringify(all));
    scheduleAutoSyncPush("word_stats");
  })()`);
  device.timers.advance(4000);
  await device.drive(undefined, { advanceTimers: false });
  assert.equal(autoSeen, 2, "second auto-push batch failed");
  const partial = await db.query(
    "select count(*)::int as n from public.user_word_progress where user_id = $1 and wrong_attempts = 42",
    [USER_A],
  );
  assert.equal(partial.rows[0].n, 200, "first 200-row batch committed");

  device.client.gate = null;
  const beforeRetry = rpcCalls(device).length;
  device.timers.advance(31000);
  await device.drive(undefined, { advanceTimers: false });
  const resumed = rpcCalls(device).slice(beforeRetry);
  assert.equal(resumed.length, 1);
  assert.equal(resumed[0].params.p_word_progress.length, 50, "only the 50 uncommitted rows are resent");
  const changed = await db.query(
    "select count(*)::int as n from public.user_word_progress where user_id = $1 and wrong_attempts = 42",
    [USER_A],
  );
  assert.equal(changed.rows[0].n, 250);
});

test("batch boundary: exactly 200 rows use one commit and 201 use two", async () => {
  // Seeded words also yield one derived user_language_stats row for "de".
  for (const [words, expectedCalls] of [
    [199, 1],
    [200, 2],
  ]) {
    const db = await createTestDatabase();
    await createUser(db, USER_A);
    const device = await createDevice(db);
    seedLocalWords(device, words);
    await signIn(device, USER_A);
    const before = rpcCalls(device).length;
    await device.drive(device.DOM.accountSyncUploadBtn.click());
    const calls = rpcCalls(device).slice(before);
    const rowsPerCall = calls.map(
      (call) =>
        call.params.p_word_progress.length +
        call.params.p_language_stats.length +
        call.params.p_attendance.length,
    );
    assert.equal(calls.length, expectedCalls, `${words + 1} rows: ${rowsPerCall}`);
    assert.ok(rowsPerCall.every((n) => n <= 200));
    assert.equal(rowsPerCall.reduce((a, b) => a + b, 0), words + 1);
    assert.equal(await serverCount(db, "user_word_progress", USER_A), words);
  }
});

test("reads page through 1000-row boundaries without gaps or duplicates", async () => {
  for (const count of [1000, 1001, 2000]) {
    const db = await createTestDatabase();
    await createUser(db, USER_A);
    await asUser(db, USER_A, async (tx) => {
      await tx.query(
        `insert into public.user_word_progress (user_id, study_lang, word_id, srs_level)
         select $1, 'de', 'p' || lpad(g::text, 5, '0'), 1 from generate_series(1, ${count}) g`,
        [USER_A],
      );
      // Identical timestamps: ordering must not depend on updated_at.
      await tx.query("update public.user_word_progress set updated_at = '2026-01-01' where user_id = $1", [USER_A]);
    });

    const device = await createDevice(db);
    await signIn(device, USER_A);
    const snapshot = await device.drive(device.run(`fetchRemoteSyncSnapshot(${JSON.stringify(USER_A)})`));
    const ids = snapshot.wordProgress.map((row) => row.word_id);
    assert.equal(ids.length, count);
    assert.equal(new Set(ids).size, count);
  }
});

test("a read that overlaps another device's commit is retried for a consistent snapshot", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const writer = await createLinkedDevice(db, USER_A, { words: 2 });

  const reader = await createDevice(db);
  await signIn(reader, USER_A);
  let committed = false;
  reader.client.gate = async (info) => {
    if (!committed && info.kind === "select" && info.table === "user_attendance") {
      committed = true;
      studyWord(writer, "w00000", { wrongAttempts: 11 });
      await writer.drive();
    }
  };
  const snapshot = await reader.drive(reader.run(`fetchRemoteSyncSnapshot(${JSON.stringify(USER_A)})`));
  const row = snapshot.wordProgress.find((r) => r.word_id === "w00000");
  assert.equal(row.wrong_attempts, 11);
  assert.equal(snapshot.syncMeta.revision, await serverRevision(db, USER_A));
});

test("two devices committing from the same revision: the stale one is rejected and asked", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const phone = await createLinkedDevice(db, USER_A, { words: 2, wrongAttempts: 1 });
  const tablet = await createDownloadedDevice(db, USER_A);
  assert.equal(syncState(phone).acceptedRevision, syncState(tablet).acceptedRevision);

  studyWord(phone, "w00000", { wrongAttempts: 5 });
  studyWord(tablet, "w00001", { wrongAttempts: 7 });
  phone.timers.advance(4000);
  tablet.timers.advance(4000);
  await Promise.all([phone.drive(), tablet.drive()]);

  const first = await serverWord(db, USER_A, "w00000");
  const second = await serverWord(db, USER_A, "w00001");
  const phoneWon = first.wrong_attempts === 5;
  const tabletWon = second.wrong_attempts === 7;
  assert.ok(phoneWon !== tabletWon, "exactly one device commits");
  const loser = phoneWon ? tablet : phone;
  assert.equal(choiceKind(loser), "conflict");
});

test("an older app build's direct write is detected and blocks auto push", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const phone = await createLinkedDevice(db, USER_A, { words: 1, wrongAttempts: 1 });

  await asUser(db, USER_A, (tx) =>
    tx.query("update public.user_word_progress set wrong_attempts = 13 where user_id = $1", [USER_A]),
  );

  studyWord(phone, "w00000", { wrongAttempts: 2 });
  await phone.drive();
  assert.equal((await serverWord(db, USER_A, "w00000")).wrong_attempts, 13);
  assert.equal(choiceKind(phone), "conflict");
});

test("guest data can still be moved into an account explicitly", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createUser(db, USER_B);
  await createLinkedDevice(db, USER_B, { words: 2, wrongAttempts: 3 });

  // Guest study on a device that never signed in, then sign in to an account
  // that already has cloud data from another device.
  const device = await createDevice(db);
  seedLocalWords(device, 3, { prefix: "guest", wrongAttempts: 4 });
  await signIn(device, USER_B);
  assert.equal(choiceKind(device), "unlinked");
  assert.equal(await serverWord(db, USER_B, "guest00000"), null, "nothing uploaded before choosing");

  await device.drive(device.DOM.accountSyncUploadBtn.click());
  assert.equal((await serverWord(db, USER_B, "guest00000")).wrong_attempts, 4);
  assert.ok(await serverWord(db, USER_B, "w00000"), "cloud-only rows are kept (merge upload)");
  assert.equal(syncState(device).ownerUserId, USER_B);
  assert.equal(statusKey(device), "account.sync_done");
});

test("a change made while a push is in flight is pushed afterwards", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const phone = await createLinkedDevice(db, USER_A, { words: 2, wrongAttempts: 1 });

  let changed = false;
  phone.client.gate = async (info) => {
    if (info.kind === "rpc" && !changed) {
      changed = true;
      studyWord(phone, "w00001", { wrongAttempts: 6 });
    }
  };
  studyWord(phone, "w00000", { wrongAttempts: 5 });
  await phone.drive();

  assert.equal((await serverWord(db, USER_A, "w00000")).wrong_attempts, 5);
  assert.equal((await serverWord(db, USER_A, "w00001")).wrong_attempts, 6);
});

test("check sync failure re-enables the button and shows an error (A07)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const phone = await createLinkedDevice(db, USER_A, { words: 1 });

  phone.client.gate = async () => {
    throw new Error("offline");
  };
  await phone.drive(phone.run("runManualRemoteSyncCheck()"), { maxRounds: 200 });
  assert.equal(phone.DOM.accountSyncCheckBtn.disabled, false);
  assert.equal(statusKey(phone), "account.sync_failed");
});

test("first upload failure restores the buttons and keeps the choice (A07)", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const device = await createDevice(db);
  seedLocalWords(device, 3);
  await signIn(device, USER_A);

  device.client.gate = async (info) => {
    if (info.kind === "rpc") throw new Error("offline");
  };
  await device.drive(device.DOM.accountSyncUploadBtn.click(), { maxRounds: 200 });
  assert.equal(device.DOM.accountSyncUploadBtn.disabled, false);
  assert.equal(device.DOM.accountSyncPanel.hidden, false);
  assert.equal(statusKey(device), "account.sync_failed");
  assert.equal(syncState(device).ownerUserId, null);
  device.client.gate = null;
  await device.drive(device.run("runManualRemoteSyncCheck()"));
  assert.equal(choiceKind(device), "first");
  assert.equal(await serverCount(db, "user_word_progress", USER_A), 0);
});

test("without the server migration nothing is pushed and the user is told", async () => {
  const db = await createTestDatabase({ withRevisionMigration: false });
  await createUser(db, USER_A);
  const device = await createDevice(db);
  seedLocalWords(device, 2);
  await signIn(device, USER_A);

  assert.equal(statusKey(device), "account.sync_server_update");
  assert.equal(device.DOM.accountSyncPanel.hidden, true);
  studyWord(device, "w00000", { wrongAttempts: 3 });
  await device.drive();
  assert.equal(await serverCount(db, "user_word_progress", USER_A), 0);
});

test("a pre-update device whose data already matches the cloud is linked silently", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const phone = await createLinkedDevice(db, USER_A, { words: 3, wrongAttempts: 2 });

  // Same learning data, but no sync state (as on a device synced by an older build).
  const storage = createMemoryStorage();
  Object.entries(phone.storage.snapshot()).forEach(([key, value]) => {
    if (key !== "karllang_sync_state_v1") storage.setItem(key, value);
  });
  const legacy = await createDevice(db, { storage });
  await signIn(legacy, USER_A);

  assert.equal(syncState(legacy).ownerUserId, USER_A);
  assert.equal(syncState(legacy).acceptedRevision, await serverRevision(db, USER_A));
  assert.equal(legacy.DOM.accountSyncPanel.hidden, true);
});

test("failed baseline write rolls account data and ownership back together", async () => {
  const device = createAppContext();
  device.run(`loadSettings(); acceptSyncBaseline("A", 1, []);
    safeSet(getSrsKey("old", "de"), "original");`);
  device.storage.failWrite = key => key === "karllang_sync_state_v1";
  assert.throws(() => device.run(`applyRemoteLocalPreview({
    srsStatesByLang: {de: {new: {level: 4}}}
  }, {userId: "B", revision: 2})`));
  assert.equal(device.run('safeGet(getSrsKey("old", "de"))'), "original");
  assert.equal(device.run('safeGet(getSrsKey("new", "de"))'), null);
  assert.equal(syncState(device).ownerUserId, "A");
  assert.equal(device.run("hasPendingSyncRecovery()"), false);
});

test("failed restoration survives restart, blocks writes and resumes after repair", () => {
  const { storage, run } = createAppContext();
  run(`loadSettings(); acceptSyncBaseline("A", 1, []); safeSet(STORAGE_KEYS.STATS, "original");
    const backupKey = backupCurrentLocalSyncData();
    safeSet(STORAGE_KEYS.STATS, "partial");
    safeSet(SYNC_APPLY_JOURNAL_KEY, JSON.stringify({backupKey}));`);
  storage.failWrite = key => key === "karllang_stats_v4";
  for (let attempt = 0; attempt < 2; attempt++) {
    const restarted = createAppContext({ storage });
    assert.equal(restarted.run("loadSettings()"), false);
    assert.equal(restarted.run('canAutoPushForUser("A")'), false);
    assert.equal(restarted.run('safeSet(STORAGE_KEYS.ATTENDANCE, "new")'), false);
    assert.throws(() => restarted.run("applyRemoteLocalPreview({})"), /recovery_failed/);
  }
  storage.failWrite = null;
  const recovered = createAppContext({ storage });
  recovered.run("loadSettings()");
  assert.equal(recovered.run("safeGet(STORAGE_KEYS.STATS)"), "original");
  assert.equal(recovered.run('canAutoPushForUser("A")'), true);
});

test("server commit followed by checkpoint failure stops before the next batch", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  const device = await createLinkedDevice(db, USER_A);
  seedLocalWords(device, 401, {prefix:"added"});
  const before = rpcCalls(device).length;
  device.storage.failWrite = key => key === "karllang_sync_state_v1";
  await assert.rejects(device.run("pushLocalSyncChanges(captureSyncContext())"),
    {code:"checkpoint_failed"});
  assert.equal(rpcCalls(device).length - before, 1);
  assert.equal(device.run(`canAutoPushForUser("${USER_A}")`), false);
  await db.close();
});

test("pending account choices isolate studies, daily summaries and uploads across restarts", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createUser(db, USER_B);
  await createLinkedDevice(db, USER_B, { words: 2 });
  const app = await createLinkedDevice(db, USER_A);
  app.run('saveDailySummary({...getDailySummary(),total:77,difficultWords:[{id:"only-A"}]})');
  await signOut(app);
  await signIn(app, USER_B);
  assert.equal(choiceKind(app), "other_account");
  assert.equal(app.run("getDailySummary().total"), 0);
  studyWord(app, "only-B", { wrongAttempts: 8 });
  await app.drive();
  assert.equal(await serverWord(db, USER_B, "only-B"), null);
  await signOut(app);

  const restarted = await createDevice(db, {storage:app.storage});
  await signIn(restarted, USER_A);
  assert.equal(restarted.run("getDailySummary().total"), 77);
  assert.equal(restarted.run('getWordState({id:"only-B"}).isNew'), true);
  assert.equal(await serverWord(db, USER_A, "only-B"), null);
  await signIn(restarted, USER_B);
  assert.equal(restarted.run('getWordStatsById("only-B").wrongAttempts'), 8);
  await restarted.drive(restarted.DOM.accountSyncUploadBtn.click());
  assert.equal((await serverWord(db, USER_B, "only-B")).wrong_attempts, 8);
  assert.equal(await serverWord(db, USER_A, "only-B"), null);
  await restarted.drive(restarted.run("runFirstSyncDownload()"));
  assert.equal(restarted.run("getDailySummary().difficultWords.length"), 0);
  await signIn(restarted, USER_A);
  assert.equal(restarted.run("getDailySummary().difficultWords[0].id"), "only-A");
  await db.close();
});

test("local changes during download abort the replace before writing any backup", async () => {
  const db = await createTestDatabase();
  await createUser(db, USER_A);
  await createLinkedDevice(db, USER_A);
  const app = await createDevice(db);
  await signIn(app, USER_A);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  let held = false;
  app.client.gate = async info => {
    if (info.kind === "select") {
      held = true;
      await waiting;
    }
  };
  const request = app.run("runFirstSyncDownload()");
  await app.drive(undefined, {until:() => held});
  studyWord(app, "new-local");
  app.run("saveStats({totalReviewed:55})");
  release();
  await app.drive(request);
  assert.equal(statusKey(app), "account_sync_local_changed");
  assert.equal(app.run("getStats().totalReviewed"), 55);
  assert.equal(app.run('getWordState({id:"new-local"}).isNew'), false);
  assert.equal(app.run("listSyncBackupKeys().length"), 0);
  await db.close();
});

test("short server pages are followed until an empty page", async () => {
  const app = createAppContext();
  const offsets = [];
  app.context.capped = {
    from() { return this; }, select() { return this; }, eq() { return this; },
    range(start, end) {
      offsets.push(start);
      return { data:[1,2,3,4,5].slice(start, Math.min(start + 2, end + 1)) };
    },
  };
  const rows = await app.run('fetchAllSyncRows(capped,"table","id",{pageSize:3})');
  assert.deepEqual(Array.from(rows), [1,2,3,4,5]);
  assert.deepEqual(offsets, [0,2,4,5]);
});

test("concurrent initializations share work only for the same account", async () => {
  const app = createAppContext();
  const ids = [];
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  app.context.getSupabaseClient = () => ({from() {}});
  app.context.upsertAuthServerRecords = async (_, user) => {
    ids.push(user.id);
    if (user.id === "A") await waiting;
  };
  const attempts = app.run('Promise.all(["A","A","B"].map(id=>ensureAuthServerRecords({id})))');
  release();
  assert.deepEqual(Array.from(await attempts), [true,true,true]);
  assert.deepEqual(ids, ["A","B"]);
});
