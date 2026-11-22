// Remote snapshot application helpers. Writes happen only when called manually.
//
// Applying cloud data replaces several localStorage keys. It is guarded by a
// verified backup and a journal: any failed write restores the backup, and a
// journal left behind by a crash is rolled back on the next start.

const SYNC_BACKUP_PREFIX = "karllang_sync_backup_";
const SYNC_APPLY_JOURNAL_KEY = "karllang_sync_apply_journal_v1";
const SYNC_BACKUP_MAX_COUNT = 3;
const SYNC_BACKUP_MAX_TOTAL_CHARS = 3 * 1024 * 1024;

function isSyncBackupKey(key) {
  return typeof key === "string" && key.startsWith(SYNC_BACKUP_PREFIX);
}

function isSyncBookkeepingKey(key) {
  return isSyncBackupKey(key) || key === SYNC_APPLY_JOURNAL_KEY;
}

function listKarlLangStorageKeys() {
  const keys = [];
  if (typeof window === "undefined" || !window.localStorage) return keys;

  for (let idx = 0; idx < window.localStorage.length; idx += 1) {
    const key = window.localStorage.key(idx);
    if (key && key.startsWith("karllang")) keys.push(key);
  }
  return keys;
}

// Learning data only: earlier backups and the apply journal are excluded so
// backups do not nest inside each other.
function getCurrentKarlLangStorageSnapshot() {
  const snapshot = {};
  listKarlLangStorageKeys().forEach((key) => {
    if (isSyncBookkeepingKey(key)) return;
    snapshot[key] = safeGet(key);
  });
  return snapshot;
}

function listSyncBackupKeys() {
  return listKarlLangStorageKeys()
    .filter(isSyncBackupKey)
    .sort((a, b) => {
      const aTime = Number(a.slice(SYNC_BACKUP_PREFIX.length)) || 0;
      const bTime = Number(b.slice(SYNC_BACKUP_PREFIX.length)) || 0;
      return aTime - bTime;
    });
}

function writeVerifiedStorageItem(key, value, write = safeSet) {
  if (!write(key, value)) return false;
  return safeGet(key) === value;
}

function readSyncBackup(backupKey) {
  const payload = parseStoredJson(safeGet(backupKey), null);
  return payload && payload.data && typeof payload.data === "object"
    ? payload
    : null;
}

// Removes the oldest backups beyond the count/size limits. `keepKey` (the backup
// just written and verified) is never removed.
function pruneSyncBackups(keepKey) {
  const keys = listSyncBackupKeys();
  let totalChars = keys.reduce((sum, key) => sum + (safeGet(key) || "").length, 0);
  let count = keys.length;

  for (const key of keys) {
    if (count <= SYNC_BACKUP_MAX_COUNT && totalChars <= SYNC_BACKUP_MAX_TOTAL_CHARS) {
      break;
    }
    if (key === keepKey) continue;
    totalChars -= (safeGet(key) || "").length;
    safeRemove(key);
    count -= 1;
  }
}

function createSyncBackupKey() {
  let stamp = Date.now();
  while (safeGet(`${SYNC_BACKUP_PREFIX}${stamp}`) !== null) {
    stamp += 1;
  }
  return `${SYNC_BACKUP_PREFIX}${stamp}`;
}

// Returns the new backup key, or null when no verified backup could be stored.
// On a failed write, older backups except the newest one are removed to make
// room and the write is retried once. The newest existing backup is kept.
function backupCurrentLocalSyncData() {
  const backupKey = createSyncBackupKey();
  const raw = JSON.stringify({
    createdAt: new Date().toISOString(),
    data: getCurrentKarlLangStorageSnapshot(),
  });

  let stored = writeVerifiedStorageItem(backupKey, raw);
  if (!stored) {
    safeRemove(backupKey);
    const older = listSyncBackupKeys();
    older.slice(0, -1).forEach(safeRemove);
    stored = writeVerifiedStorageItem(backupKey, raw);
  }
  if (!stored) {
    safeRemove(backupKey);
    console.warn("[sync] local backup could not be stored.");
    return null;
  }

  pruneSyncBackups(backupKey);
  console.info("[sync] local backup created.", {
    backupKey,
    chars: raw.length,
  });
  return backupKey;
}

// Restores every learning-data key to its backed-up value. Keys created after the
// backup are removed first so the restore has room to write.
function hasPendingSyncRecovery() {
  return safeGet(SYNC_APPLY_JOURNAL_KEY) !== null;
}

function requireHealthySyncStorage() {
  if (hasPendingSyncRecovery()) throw createSyncError("recovery_failed");
}

function removeVerified(key) {
  return rawRemove(key) && safeGet(key) === null;
}

function restoreLocalSyncBackup(backupKey) {
  const payload = readSyncBackup(backupKey);
  if (!payload) return false;

  let ok = true;
  const data = payload.data;
  listKarlLangStorageKeys().forEach((key) => {
    if (isSyncBookkeepingKey(key)) return;
    if (!Object.prototype.hasOwnProperty.call(data, key) && !removeVerified(key)) ok = false;
  });

  Object.entries(data).forEach(([key, value]) => {
    if (value === null || typeof value === "undefined") {
      if (!removeVerified(key)) ok = false;
      return;
    }
    if (safeGet(key) === value) return;
    if (!writeVerifiedStorageItem(key, value, rawSet)) ok = false;
  });
  return ok;
}

function recoverInterruptedSyncApply() {
  if (!hasPendingSyncRecovery()) return "clean";
  const journal = parseStoredJson(safeGet(SYNC_APPLY_JOURNAL_KEY), null);
  if (journal?.backupKey && restoreLocalSyncBackup(journal.backupKey) &&
      removeVerified(SYNC_APPLY_JOURNAL_KEY)) return "recovered";
  return "recovery_failed";
}

function buildSrsStorageWrites(srsStatesByLang) {
  const writes = [];
  Object.entries(srsStatesByLang || {}).forEach(([lang, byWordId]) => {
    Object.entries(byWordId || {}).forEach(([wordId, state]) => {
      writes.push([
        getSrsKey(wordId, lang),
        JSON.stringify({
          level: normalizeSyncSrsLevel(state.level),
          lastReviewed: toSyncInteger(state.lastReviewed),
          nextDue: toSyncInteger(state.nextDue),
          isNew: state.isNew !== false,
        }),
      ]);
    });
  });
  return writes;
}

function buildPreviewStorageWrites(preview, nextSettings) {
  const writes = [];
  if (nextSettings) {
    writes.push([STORAGE_KEYS.SETTINGS, JSON.stringify(nextSettings)]);
  }
  writes.push([STORAGE_KEYS.STATS, JSON.stringify(preview.statsByLang || {})]);
  writes.push([
    STORAGE_KEYS.WORD_STATS,
    JSON.stringify(preview.wordStatsByLang || {}),
  ]);
  writes.push([
    STORAGE_KEYS.ATTENDANCE,
    JSON.stringify({
      dates: Array.from(new Set(preview.attendanceDates || [])).sort(),
    }),
  ]);
  writes.push(...buildSrsStorageWrites(preview.srsStatesByLang));
  writes.push([STORAGE_KEYS.USER_DATA_SCHEMA, USER_DATA_SCHEMA_VERSION]);
  return writes;
}

// Replaces local learning data with the preview. Throws (with the original data
// restored) when the backup or any write fails.
function applyPreviewToStorage(preview, nextSettings, baseline) {
  requireHealthySyncStorage();
  const backupKey = backupCurrentLocalSyncData();
  if (!backupKey) {
    throw createSyncError("backup_failed", "Could not back up local learning data.");
  }
  if (
    !writeVerifiedStorageItem(
      SYNC_APPLY_JOURNAL_KEY,
      JSON.stringify({ backupKey, startedAt: new Date().toISOString() }),
    )
  ) {
    throw createSyncError("backup_failed", "Could not start the local apply.", {
      backupKey,
    });
  }

  try {
    const writes = buildPreviewStorageWrites(preview, nextSettings);
    const nextSrsKeys = new Set();
    writes.forEach(([key, value]) => {
      if (key.startsWith(STORAGE_KEYS.SRS_PREFIX)) nextSrsKeys.add(key);
      if (!writeVerifiedStorageItem(key, value, rawSet)) {
        throw createSyncError("apply_failed", `Could not write ${key}.`);
      }
    });

    listKarlLangStorageKeys().forEach((key) => {
      if (key.startsWith(STORAGE_KEYS.SRS_PREFIX) && !nextSrsKeys.has(key)) {
        if (!removeVerified(key)) throw createSyncError("apply_failed");
      }
    });
    if (!removeVerified(STORAGE_KEYS.STUDY_WORD_SET)) throw createSyncError("apply_failed");
    if (baseline) {
      const snapshot = buildLocalSyncSnapshot(baseline.userId);
      const settings = buildServerSettingsPayload(baseline.userId, nextSettings || SETTINGS);
      acceptSyncBaseline(baseline.userId, baseline.revision, buildSyncRowEntries(snapshot, settings), rawSet);
    }
    if (!removeVerified(SYNC_APPLY_JOURNAL_KEY)) throw createSyncError("apply_failed");
  } catch (error) {
    const restored = recoverInterruptedSyncApply() === "recovered";
    if (!restored) {
      error.code = "recovery_failed";
      if (typeof window.location.reload === "function") window.location.reload();
    }
    error.backupKey = backupKey;
    error.restored = restored;
    if (!error.code) error.code = "apply_failed";
    throw error;
  }

  return backupKey;
}

function applyRemoteLocalPreview(localPreview, baseline) {
  const preview = localPreview || {};
  const currentUiLang = SETTINGS.uiLang || CURRENT_LANG || "ko";
  const nextSettings = preview.settings
    ? { ...DEFAULT_SETTINGS, ...preview.settings, uiLang: currentUiLang }
    : null;

  let backupKey = null;
  withAutoSyncSuppressed(() => {
    backupKey = applyPreviewToStorage(preview, nextSettings, baseline);
    if (nextSettings) {
      SETTINGS = nextSettings;
      CURRENT_LANG = SETTINGS.uiLang || "ko";
    }
    clearStudyWordSetCache();
  });

  hydrateSettingsToUI();
  refreshUiLangSelectLabels();
  applyTranslations();
  updateCefrProgress();
  updateStudyStartSummary();
  renderAttendance();
  showReadyState();

  const summary = {
    backupKey,
    statsLangs: Object.keys(preview.statsByLang || {}).length,
    wordStatsLangs: Object.keys(preview.wordStatsByLang || {}).length,
    srsLangs: Object.keys(preview.srsStatesByLang || {}).length,
    attendance: (preview.attendanceDates || []).length,
  };
  console.info("[sync] remote local preview applied.", summary);
  return summary;
}
