// Remote/local sync checks. Comparison is read-only; a push happens only when the
// server is still at the revision this device accepted.

const SYNC_DIFF_CHECK_DELAY_MS = 1200;
const SYNC_DIFF_FOREGROUND_MIN_INTERVAL_MS = 60 * 1000;
const SYNC_MANUAL_STATUS_MIN_MS = 1200;

let SYNC_DIFF_TIMER = null;
let SYNC_DIFF_PROMISE = null;
let SYNC_DIFF_PROMISE_USER_ID = null;
let SYNC_DIFF_CHECKED_USER_ID = null;
let SYNC_DIFF_LAST_CHECK_AT = 0;
let SYNC_DIFF_LIFECYCLE_READY = false;
let SYNC_STATUS_KEY = null;
let SYNC_STATUS_FALLBACK = "";

function setAccountSyncStatus(key, fallback) {
  SYNC_STATUS_KEY = key;
  SYNC_STATUS_FALLBACK = fallback || "";
  if (!DOM.accountSyncStatus) return;
  DOM.accountSyncStatus.textContent = key ? trKey(key, fallback || "") : "";
}

function refreshAccountSyncStatusTranslation() {
  setAccountSyncStatus(SYNC_STATUS_KEY, SYNC_STATUS_FALLBACK);
}

function countByStudyLang(rows) {
  const counts = {};
  (rows || []).forEach((row) => {
    const lang = row.study_lang || "unknown";
    counts[lang] = (counts[lang] || 0) + 1;
  });
  return counts;
}

function normalizeBooleanForDiff(value) {
  return value === true;
}

function normalizeWordProgressForDiff(row) {
  return {
    study_lang: row.study_lang,
    word_id: String(row.word_id),
    srs_level: toSyncInteger(row.srs_level),
    last_reviewed: toSyncInteger(row.last_reviewed),
    next_due: toSyncInteger(row.next_due),
    is_new: row.is_new !== false,
    bookmarked: normalizeBooleanForDiff(row.bookmarked),
    wrong_attempts: toSyncInteger(row.wrong_attempts),
    hard_count: toSyncInteger(row.hard_count),
    last_wrong_at: toSyncInteger(row.last_wrong_at),
    last_hard_at: toSyncInteger(row.last_hard_at),
    total_views: toSyncInteger(row.total_views),
  };
}

function normalizeLanguageStatsForDiff(row) {
  return {
    study_lang: row.study_lang,
    total_reviewed: toSyncInteger(row.total_reviewed),
    new_learned: toSyncInteger(row.new_learned),
    last_studied_at: normalizeLastStudyTime(row.last_studied_at),
  };
}

function normalizeRemoteSettingsForDiff(remoteSettings) {
  return {
    study_lang: normalizeRemoteStudyLang(remoteSettings.study_lang),
    mode: normalizeRemoteMode(remoteSettings.mode),
    goal_typing: normalizeRemoteGoal(remoteSettings.goal_typing),
    goal_card: normalizeRemoteGoal(remoteSettings.goal_card),
    new_word_cefr: normalizeRemoteCefr(remoteSettings.new_word_cefr),
    new_word_category: remoteSettings.new_word_category || "all",
    sound_enabled: remoteSettings.sound_enabled !== false,
    haptic_enabled: remoteSettings.haptic_enabled !== false,
    reminder_enabled: remoteSettings.reminder_enabled === true,
    reminder_time: normalizeReminderTime(remoteSettings.reminder_time),
  };
}

function sortByJsonValue(items) {
  return [...items].sort((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b)),
  );
}

function rowsMatchForDiff(localRows, remoteRows, normalizeRow) {
  const localNormalized = sortByJsonValue((localRows || []).map(normalizeRow));
  const remoteNormalized = sortByJsonValue((remoteRows || []).map(normalizeRow));
  return JSON.stringify(localNormalized) === JSON.stringify(remoteNormalized);
}

function settingsMatchForDiff(userId, remoteSettings) {
  if (!remoteSettings || typeof buildServerSettingsPayload !== "function") {
    return false;
  }

  const localSettings = buildServerSettingsPayload(userId);
  const remoteComparableSettings = normalizeRemoteSettingsForDiff(remoteSettings);
  const comparableKeys = [
    "study_lang",
    "mode",
    "goal_typing",
    "goal_card",
    "new_word_cefr",
    "new_word_category",
    "sound_enabled",
    "haptic_enabled",
    "reminder_enabled",
    "reminder_time",
  ];

  return comparableKeys.every(
    (key) => localSettings[key] === remoteComparableSettings[key],
  );
}

function buildSyncDiffSummary(userId, localSnapshot, remoteSnapshot) {
  const localAttendanceDates = (localSnapshot.attendance || [])
    .map((row) => row.date_key)
    .sort();
  const remoteAttendanceDates = (remoteSnapshot.attendance || [])
    .map((row) => row.date_key)
    .sort();

  const wordProgressMatch = rowsMatchForDiff(
    localSnapshot.wordProgress,
    remoteSnapshot.wordProgress,
    normalizeWordProgressForDiff,
  );
  const languageStatsMatch = rowsMatchForDiff(
    localSnapshot.languageStats,
    remoteSnapshot.languageStats,
    normalizeLanguageStatsForDiff,
  );
  const attendanceMatch =
    JSON.stringify(localAttendanceDates) === JSON.stringify(remoteAttendanceDates);
  const settingsMatch = settingsMatchForDiff(userId, remoteSnapshot.settings);

  return {
    hasDifference:
      !wordProgressMatch ||
      !languageStatsMatch ||
      !attendanceMatch ||
      !settingsMatch,
    firstMigrationCompleted:
      remoteSnapshot.syncMeta?.first_migration_completed === true,
    settingsMatch,
    wordProgressMatch,
    languageStatsMatch,
    attendanceMatch,
    local: {
      wordProgress: localSnapshot.wordProgress.length,
      languageStats: localSnapshot.languageStats.length,
      attendance: localSnapshot.attendance.length,
      wordProgressByLang: countByStudyLang(localSnapshot.wordProgress),
    },
    remote: {
      wordProgress: remoteSnapshot.wordProgress.length,
      languageStats: remoteSnapshot.languageStats.length,
      attendance: remoteSnapshot.attendance.length,
      wordProgressByLang: countByStudyLang(remoteSnapshot.wordProgress),
      lastPushAt: remoteSnapshot.syncMeta?.last_push_at || null,
      lastPullAt: remoteSnapshot.syncMeta?.last_pull_at || null,
    },
  };
}

// Decides what the device should do with the server state, without writing
// anything unless the server is exactly at the revision this device accepted:
// - server unchanged since the accepted revision: push local changes (if any);
// - contents already equal: record the server revision as accepted;
// - otherwise: stop automatic pushes and ask the user which data to keep.
// Must run inside runSyncExclusive.
async function evaluateRemoteSyncStateUnlocked(context, options = {}) {
  if (!isSyncContextCurrent(context)) return null;
  const userId = context.userId;

  requireHealthySyncStorage();
  if (!await ensureAuthServerRecords(getAuthState().user)) throw createSyncError("bootstrap_failed");
  if (!isSyncContextCurrent(context)) return null;
  const remoteSnapshot = await fetchRemoteSyncSnapshot(userId);
  if (!isSyncContextCurrent(context)) return null;

  const remoteRevision = getRemoteSyncRevision(remoteSnapshot);
  if (remoteRevision === null) {
    setSyncBlock("server_upgrade", userId);
    return { status: "server_upgrade_required" };
  }

  const state = loadSyncState();
  const { snapshot: localSnapshot, entries } = buildCurrentSyncEntries(userId);
  const localChanged =
    collectChangedSyncEntries(entries, state.baseHashes).length > 0;

  if (state.ownerUserId === userId && state.acceptedRevision === remoteRevision) {
    clearSyncBlock();
    hideSyncChoice();
    if (!localChanged && !state.pendingFirstMigration) {
      return { status: "up_to_date", pushed: false };
    }
    try {
      await pushLocalSyncChanges(context, { reason: options.reason });
    } catch (error) {
      if (isSyncErrorCode(error, "sync_conflict") && !options.retriedAfterConflict) {
        return evaluateRemoteSyncStateUnlocked(context, {
          ...options,
          retriedAfterConflict: true,
        });
      }
      throw error;
    }
    return { status: "up_to_date", pushed: true };
  }

  const firstDone = remoteSnapshot.syncMeta?.first_migration_completed === true;
  const otherOwner = !!state.ownerUserId && state.ownerUserId !== userId;

  if (!firstDone) {
    const localCount = countLocalSyncData(localSnapshot);
    const remoteCount = countRemoteSyncData(remoteSnapshot);
    if (localCount === 0 && remoteCount === 0) {
      // Nothing on either side: link this device so its first study uploads.
      acceptSyncBaseline(userId, remoteRevision, []);
      const linked = loadSyncState();
      linked.pendingFirstMigration = true;
      saveSyncState(linked);
      clearSyncBlock();
      hideSyncChoice();
      return { status: "linked_empty" };
    }
    setSyncBlock("first", userId, remoteRevision);
    showFirstSyncChoice({ localCount, remoteCount, otherOwner, remoteRevision });
    return { status: "choice", kind: "first", localCount, remoteCount };
  }

  const summary = buildSyncDiffSummary(userId, localSnapshot, remoteSnapshot);
  console.info("[sync] remote/local diff checked.", summary);

  if (!summary.hasDifference) {
    acceptSyncBaseline(userId, remoteRevision, entries);
    clearSyncBlock();
    hideSyncChoice();
    return { status: "up_to_date", pushed: false, summary };
  }

  let kind = "conflict";
  if (!state.ownerUserId) kind = profilePrefix() && profileIndex.primaryLinked ? "other_account" : "unlinked";
  else if (otherOwner) kind = "other_account";
  else if (!localChanged) kind = "remote_newer";

  setSyncBlock(kind, userId, remoteRevision);
  showPostMigrationSyncChoice({ kind, remoteRevision });
  return { status: "choice", kind, summary };
}

async function checkRemoteLocalSyncDiff(options = {}) {
  const context = captureSyncContext();
  if (!context.userId) return null;
  if (
    SYNC_DIFF_PROMISE &&
    SYNC_DIFF_PROMISE_USER_ID === context.userId &&
    SYNC_DIFF_PROMISE.generation === context.generation
  ) {
    return SYNC_DIFF_PROMISE;
  }

  const diffPromise = runSyncExclusive(() =>
    evaluateRemoteSyncStateUnlocked(context, options),
  );
  diffPromise.generation = context.generation;

  SYNC_DIFF_PROMISE = diffPromise;
  SYNC_DIFF_PROMISE_USER_ID = context.userId;

  try {
    const result = await diffPromise;
    if (result?.status === "server_upgrade_required" && isSyncContextCurrent(context)) {
      setAccountSyncStatus(
        "account.sync_server_update",
        "Sync is paused until the server is updated.",
      );
    }
    return result;
  } finally {
    if (SYNC_DIFF_PROMISE === diffPromise) {
      SYNC_DIFF_PROMISE = null;
      SYNC_DIFF_PROMISE_USER_ID = null;
    }
  }
}

// options.force: re-check even if this user was already checked (throttled).
// options.immediate: re-check now, bypassing both the once-per-user guard and the
// throttle (used after a rejected push). options.delayMs overrides the delay.
function scheduleRemoteLocalDiffCheck(reason = "startup", options = {}) {
  const userId = getCurrentAuthUserId();
  if (!userId) return;

  const immediate = options.immediate === true;
  const force = immediate || options.force === true;
  const now = Date.now();
  if (!force && SYNC_DIFF_CHECKED_USER_ID === userId) return;
  if (
    !immediate &&
    force &&
    SYNC_DIFF_LAST_CHECK_AT > 0 &&
    now - SYNC_DIFF_LAST_CHECK_AT < SYNC_DIFF_FOREGROUND_MIN_INTERVAL_MS
  ) {
    return;
  }

  if (SYNC_DIFF_TIMER) {
    clearTimeout(SYNC_DIFF_TIMER);
  }

  const context = captureSyncContext();
  const delayMs = immediate ? 0 : options.delayMs ?? SYNC_DIFF_CHECK_DELAY_MS;
  SYNC_DIFF_TIMER = setTimeout(async () => {
    SYNC_DIFF_TIMER = null;
    if (!isSyncContextCurrent(context)) return;
    SYNC_DIFF_LAST_CHECK_AT = Date.now();
    try {
      const result = await checkRemoteLocalSyncDiff({ reason });
      if (result && isSyncContextCurrent(context)) {
        SYNC_DIFF_CHECKED_USER_ID = context.userId;
        console.info("[sync] background sync check complete.", {
          reason,
          status: result.status,
        });
      }
    } catch (error) {
      console.info("[sync] background sync check failed.", error);
    }
  }, delayMs);
}

function resetRemoteLocalDiffState() {
  SYNC_DIFF_CHECKED_USER_ID = null;
  SYNC_DIFF_LAST_CHECK_AT = 0;
  SYNC_DIFF_PROMISE = null;
  SYNC_DIFF_PROMISE_USER_ID = null;
  setAccountSyncStatus(null, "");
  if (SYNC_DIFF_TIMER) {
    clearTimeout(SYNC_DIFF_TIMER);
    SYNC_DIFF_TIMER = null;
  }
}

function getSyncErrorStatus(error) {
  if (isSyncErrorCode(error, "local_changed")) {
    return ["account_sync_local_changed", "Study in progress or data changed. Check sync again."];
  }
  if (isSyncErrorCode(error, "checkpoint_failed")) {
    return ["account.sync_checkpoint_failed", "Saved online. Check sync again to restore this device’s sync status."];
  }
  if (isSyncErrorCode(error, "recovery_failed")) {
    return ["account.sync_recovery_failed", "Learning data recovery is pending. Free some storage and restart."];
  }
  if (isSyncErrorCode(error, "server_upgrade_required")) {
    return ["account.sync_server_update", "Sync is paused until the server is updated."];
  }
  if (isSyncErrorCode(error, "backup_failed") || isSyncErrorCode(error, "apply_failed")) {
    return [
      "account.sync_storage_failed",
      "Not enough storage to apply cloud data. This device's data was kept.",
    ];
  }
  if (error && error.committedRows > 0) {
    return ["account.sync_partial", "Only part of the data was uploaded. Try again."];
  }
  return ["account.sync_failed", "Sync failed. Try again."];
}

// "Check sync" reads and compares first. It never uploads just because it was
// pressed; see evaluateRemoteSyncStateUnlocked for when a push is safe.
async function runManualRemoteSyncCheck() {
  if (navigator.onLine === false) {
    setAccountSyncStatus("account.offline", offlineAccountMessage());
    return null;
  }
  const context = captureSyncContext();
  if (!context.userId) return null;

  const startedAt = Date.now();
  const button = DOM.accountSyncCheckBtn;
  if (button) {
    button.disabled = true;
  }
  setAccountSyncStatus("account.sync_checking_short", "Checking...");
  if (AUTO_SYNC_TIMER) {
    clearTimeout(AUTO_SYNC_TIMER);
    AUTO_SYNC_TIMER = null;
  }

  let result = null;
  let failure = null;
  try {
    result = await checkRemoteLocalSyncDiff({ reason: "manual_check", manual: true });
  } catch (error) {
    failure = error;
    console.warn("[sync] manual sync check failed.", error);
  }

  const elapsed = Date.now() - startedAt;
  if (elapsed < SYNC_MANUAL_STATUS_MIN_MS) {
    await new Promise((resolve) =>
      setTimeout(resolve, SYNC_MANUAL_STATUS_MIN_MS - elapsed),
    );
  }

  if (isSyncContextCurrent(context)) {
    if (failure) {
      setAccountSyncStatus(...getSyncErrorStatus(failure));
    } else if (result?.status === "server_upgrade_required") {
      setAccountSyncStatus(
        "account.sync_server_update",
        "Sync is paused until the server is updated.",
      );
    } else if (result?.status === "choice") {
      setAccountSyncStatus(null, "");
    } else if (result) {
      setAccountSyncStatus("account.sync_up_to_date", "Cloud data is up to date.");
    } else {
      setAccountSyncStatus(null, "");
    }
  }

  if (button) {
    button.disabled = !getCurrentAuthUserId();
    button.textContent = trKey("account.sync_check", "Check sync");
  }
  return result;
}

function initRemoteSyncLifecycleChecks() {
  if (SYNC_DIFF_LIFECYCLE_READY) return;
  SYNC_DIFF_LIFECYCLE_READY = true;

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      scheduleRemoteLocalDiffCheck("visibility_resume", { force: true });
    }
  });

  window.addEventListener("focus", () => {
    scheduleRemoteLocalDiffCheck("window_focus", { force: true });
  });

  if (NativeApp && typeof NativeApp.addListener === "function") {
    NativeApp.addListener("appStateChange", (state) => {
      if (state?.isActive) {
        scheduleRemoteLocalDiffCheck("native_resume", { force: true });
      }
    });
  }
}
