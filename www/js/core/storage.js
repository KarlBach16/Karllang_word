// The first account keeps the legacy keys, including any guest progress.
// Subsequent accounts get independent settings, records, checkpoints and backups.
// Keep the last profile active offline and across restarts.
const PROFILE_INDEX_KEY = "kl_active_profile_v1";
let profileIndex = readProfileIndex();

function readProfileIndex() {
  try {
    return JSON.parse(window.localStorage.getItem(PROFILE_INDEX_KEY)) || {};
  } catch {
    return {};
  }
}

function profilePrefix() {
  return profileIndex.active && profileIndex.active !== profileIndex.primary
    ? `kl_profile_${encodeURIComponent(profileIndex.active)}:`
    : "";
}

function profileStorageKey(key) {
  if (key === STORAGE_KEYS.AUTH_RETURN_VIEW || key === "karllang_sync_device_id_v1") return key;
  return profilePrefix() + key;
}

function selectLearningProfile(userId) {
  const owner = loadSyncState().ownerUserId;
  const primary = profileIndex.primary || owner || userId;
  const previous = profilePrefix();
  profileIndex = { primary, active: userId, primaryLinked: profileIndex.primaryLinked || owner === primary };
  try {
    window.localStorage.setItem(PROFILE_INDEX_KEY, JSON.stringify(profileIndex));
  } catch {
    // The in-memory scope still isolates this account. Never fall back to writing
    // into another account's storage, even when the device is full.
    console.warn("[storage] Could not persist profile selection.");
  }
  if (previous === profilePrefix()) return;
  if (typeof LAST_STUDY_WORD_IDS !== "undefined") LAST_STUDY_WORD_IDS = [];
  if (typeof goToStudyFromNav === "function" &&
      (TRAINING_MODE_ACTIVE || APP_STATE.phase !== "READY" || APP_STATE.currentView === "wordDrop")) {
    goToStudyFromNav();
  }
  withAutoSyncSuppressed(() => {
    if (!safeGet(STORAGE_KEYS.SETTINGS)) {
      // Keep device preferences, but do not opt another user into notifications.
      SETTINGS = { ...SETTINGS, studyReminderEnabled: false };
      saveSettings();
    }
    if (loadSettings() === false) {
      if (typeof showSyncRecoveryScreen === "function") showSyncRecoveryScreen();
      return;
    }
    refreshLearningProfile();
  });
}

// localStorage helpers and user-data migration utilities.

// Stage synchronous study writes so repeated updates see one coherent snapshot.
let stagedStudyWrites = null;

function safeGet(key) {
  if (stagedStudyWrites?.has(key)) return stagedStudyWrites.get(key);
  try {
    return window.localStorage.getItem(profileStorageKey(key));
  } catch (e) {
    return null;
  }
}

// Returns false when the write failed (for example, storage quota exceeded).
function safeSet(key, value) {
  if (typeof hasPendingSyncRecovery === "function" && hasPendingSyncRecovery()) return false;
  if (stagedStudyWrites) {
    stagedStudyWrites.set(key, value);
    return true;
  }
  return rawSet(key, value);
}

function rawSet(key, value) {
  try {
    window.localStorage.setItem(profileStorageKey(key), value);
    return true;
  } catch (e) {
    return false;
  }
}

function safeRemove(key) {
  if (typeof hasPendingSyncRecovery === "function" && hasPendingSyncRecovery()) return false;
  return rawRemove(key);
}

function rawRemove(key) {
  try {
    window.localStorage.removeItem(profileStorageKey(key));
    return true;
  } catch (e) {
    return false;
  }
}

function parseStoredJson(raw, fallback = null) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function getStoredStudyLangFallback() {
  const parsed = parseStoredJson(safeGet(STORAGE_KEYS.SETTINGS), null);
  const lang =
    parsed && typeof parsed.studyLang === "string" ? parsed.studyLang : "de";
  return lang.toLowerCase();
}

function looksLikeFlatStats(obj) {
  return (
    obj &&
    typeof obj === "object" &&
    (Object.prototype.hasOwnProperty.call(obj, "totalReviewed") ||
      Object.prototype.hasOwnProperty.call(obj, "newLearned"))
  );
}

function looksLikeWordStatEntry(obj) {
  return (
    obj &&
    typeof obj === "object" &&
    (Object.prototype.hasOwnProperty.call(obj, "bookmarked") ||
      Object.prototype.hasOwnProperty.call(obj, "wrongAttempts") ||
      Object.prototype.hasOwnProperty.call(obj, "hardCount") ||
      Object.prototype.hasOwnProperty.call(obj, "lastWrongAt") ||
      Object.prototype.hasOwnProperty.call(obj, "lastHardAt"))
  );
}

function looksLikeFlatWordStats(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  return Object.values(obj).some(looksLikeWordStatEntry);
}

function migrateJsonStorageKey({ fromKey, toKey, transform }) {
  const current = parseStoredJson(safeGet(toKey), null);
  if (current && typeof current === "object") return false;

  const legacy = parseStoredJson(safeGet(fromKey), null);
  if (!legacy || typeof legacy !== "object") return false;

  const migrated = transform ? transform(legacy) : legacy;
  safeSet(toKey, JSON.stringify(migrated));
  return true;
}

function normalizeStatsStorageShape() {
  const raw = safeGet(STORAGE_KEYS.STATS);
  const parsed = parseStoredJson(raw, null);
  if (!looksLikeFlatStats(parsed)) return false;

  const lang = getStoredStudyLangFallback();
  safeSet(STORAGE_KEYS.STATS, JSON.stringify({ [lang]: parsed }));
  return true;
}

function normalizeWordStatsStorageShape() {
  const raw = safeGet(STORAGE_KEYS.WORD_STATS);
  const parsed = parseStoredJson(raw, null);
  if (!looksLikeFlatWordStats(parsed)) return false;

  const lang = getStoredStudyLangFallback();
  safeSet(STORAGE_KEYS.WORD_STATS, JSON.stringify({ [lang]: parsed }));
  return true;
}

function migrateUserData() {
  // A cloud-data apply interrupted by a crash or reload is rolled back first.
  if (typeof recoverInterruptedSyncApply === "function") {
    if (recoverInterruptedSyncApply() === "recovery_failed") return false;
  }

  const currentSchema = safeGet(STORAGE_KEYS.USER_DATA_SCHEMA);

  // 예전 키나 단일언어 저장 구조가 남아 있으면 삭제하지 않고 현재 구조로 옮긴다.
  migrateJsonStorageKey({
    fromKey: "karllang_stats_v3",
    toKey: STORAGE_KEYS.STATS,
    transform: (legacy) =>
      looksLikeFlatStats(legacy)
        ? { [getStoredStudyLangFallback()]: legacy }
        : legacy,
  });

  migrateJsonStorageKey({
    fromKey: "karllang_word_stats_v3",
    toKey: STORAGE_KEYS.WORD_STATS,
    transform: (legacy) =>
      looksLikeFlatWordStats(legacy)
        ? { [getStoredStudyLangFallback()]: legacy }
        : legacy,
  });

  normalizeStatsStorageShape();
  normalizeWordStatsStorageShape();

  if (currentSchema !== USER_DATA_SCHEMA_VERSION) {
    safeSet(STORAGE_KEYS.USER_DATA_SCHEMA, USER_DATA_SCHEMA_VERSION);
  }
}

function shouldResetLearningDataForDataVersion(previousVersion, nextVersion) {
  if (!previousVersion || previousVersion === nextVersion) return false;

  // 단어 ID 체계가 실제로 깨지는 버전만 여기에 명시한다.
  // UI/기능 업데이트와 일반 단어 데이터 보강은 학습기록을 보존한다.
  const wordIdBreakingChanges = new Set([]);
  return wordIdBreakingChanges.has(`${previousVersion}->${nextVersion}`);
}

//학습 진도 초기화용
function resetKarlLangData() {
  Object.keys(localStorage)
    .filter((key) => key.toLowerCase().includes("karllang"))
    .forEach((key) => localStorage.removeItem(key));
  location.reload();
}
