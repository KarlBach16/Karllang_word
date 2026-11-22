// Per-device sync bookkeeping: which account the local learning data belongs to,
// the server revision this device last accepted, and fingerprints of the rows at
// that revision. Only rows that changed locally since then are pushed.

const SYNC_STATE_KEY = "karllang_sync_state_v1";
const SYNC_DEVICE_ID_KEY = "karllang_sync_device_id_v1";

let SYNC_AUTH_GENERATION = 0;
let SYNC_LOCAL_CHANGE_SEQ = 0;
let SYNC_EXCLUSIVE_TAIL = Promise.resolve();
let SYNC_BLOCK = null;

function createSyncError(code, message, extra = {}) {
  const error = new Error(message || code);
  error.code = code;
  Object.assign(error, extra);
  return error;
}

function isSyncErrorCode(error, code) {
  return !!error && error.code === code;
}

function createEmptySyncState() {
  return {
    version: 1,
    ownerUserId: null,
    acceptedRevision: null,
    baseHashes: {},
    pendingFirstMigration: false,
  };
}

function normalizeSyncRevision(value) {
  if (value === null || typeof value === "undefined" || value === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function loadSyncState() {
  const parsed = parseStoredJson(safeGet(SYNC_STATE_KEY), null);
  const empty = createEmptySyncState();
  if (!parsed || typeof parsed !== "object") return empty;

  return {
    version: 1,
    ownerUserId:
      typeof parsed.ownerUserId === "string" && parsed.ownerUserId
        ? parsed.ownerUserId
        : null,
    acceptedRevision: normalizeSyncRevision(parsed.acceptedRevision),
    baseHashes:
      parsed.baseHashes && typeof parsed.baseHashes === "object"
        ? { ...parsed.baseHashes }
        : {},
    pendingFirstMigration: parsed.pendingFirstMigration === true,
  };
}

function saveSyncState(state, write = safeSet) {
  return writeVerifiedStorageItem(SYNC_STATE_KEY, JSON.stringify(state), write);
}

function getSyncDeviceId() {
  const stored = safeGet(SYNC_DEVICE_ID_KEY);
  if (stored) return stored;

  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  safeSet(SYNC_DEVICE_ID_KEY, random);
  return random;
}

// Sign-in, sign-out and account switches start a new generation. Async sync work
// captures the generation up front and drops its result if it changed.
function bumpSyncAuthGeneration() {
  SYNC_AUTH_GENERATION += 1;
  SYNC_BLOCK = null;
}

function captureSyncContext() {
  return {
    userId: getCurrentAuthUserId(),
    generation: SYNC_AUTH_GENERATION,
  };
}

function isSyncContextCurrent(context) {
  return (
    !!context &&
    !!context.userId &&
    context.generation === SYNC_AUTH_GENERATION &&
    context.userId === getCurrentAuthUserId()
  );
}

function noteLocalSyncChange() {
  SYNC_LOCAL_CHANGE_SEQ += 1;
}

function getLocalSyncChangeSeq() {
  return SYNC_LOCAL_CHANGE_SEQ;
}

// Pull, push and local apply run one at a time. Tasks must not await another
// runSyncExclusive call, or they wait on themselves.
function runSyncExclusive(task) {
  const run = SYNC_EXCLUSIVE_TAIL.then(task, task);
  SYNC_EXCLUSIVE_TAIL = run.catch(() => {});
  return run;
}

// While a block is set for the signed-in user, automatic pushes stop until the
// user resolves the sync choice.
function setSyncBlock(kind, userId, remoteRevision = null) {
  SYNC_BLOCK = { kind, userId, remoteRevision };
}

function getSyncBlock(userId = getCurrentAuthUserId()) {
  return SYNC_BLOCK && SYNC_BLOCK.userId === userId ? { ...SYNC_BLOCK } : null;
}

function clearSyncBlock() {
  SYNC_BLOCK = null;
}

function canAutoPushForUser(userId) {
  if (!userId || hasPendingSyncRecovery() || getSyncBlock(userId)) return false;
  const state = loadSyncState();
  return state.ownerUserId === userId && state.acceptedRevision !== null;
}

// 53-bit string hash (cyrb53). Used only to detect local row changes.
function hashSyncValue(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let idx = 0; idx < text.length; idx += 1) {
    const ch = text.charCodeAt(idx);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function withoutUserId(row) {
  const { user_id: _userId, ...rest } = row || {};
  return rest;
}

// Flattens a local snapshot into keyed entries: settings, one entry per word,
// language and attendance date.
function buildSyncRowEntries(snapshot, settingsPayload) {
  const entries = [];
  const data = snapshot || {};

  if (settingsPayload) {
    const row = withoutUserId(settingsPayload);
    entries.push({ table: "settings", key: "s", row, hash: hashSyncValue(row) });
  }

  (data.wordProgress || []).forEach((source) => {
    const row = withoutUserId(source);
    entries.push({
      table: "wordProgress",
      key: `w|${row.study_lang}|${row.word_id}`,
      row,
      hash: hashSyncValue(row),
    });
  });

  (data.languageStats || []).forEach((source) => {
    const row = withoutUserId(source);
    entries.push({
      table: "languageStats",
      key: `l|${row.study_lang}`,
      row,
      hash: hashSyncValue(row),
    });
  });

  (data.attendance || []).forEach((source) => {
    const row = withoutUserId(source);
    entries.push({
      table: "attendance",
      key: `a|${row.date_key}`,
      row,
      hash: "1",
    });
  });

  return entries;
}

function buildSyncBaseHashes(entries) {
  const hashes = {};
  (entries || []).forEach((entry) => {
    hashes[entry.key] = entry.hash;
  });
  return hashes;
}

function collectChangedSyncEntries(entries, baseHashes) {
  const base = baseHashes || {};
  return (entries || []).filter((entry) => base[entry.key] !== entry.hash);
}

function buildCurrentSyncEntries(userId) {
  const snapshot = buildLocalSyncSnapshot(userId);
  const settingsPayload =
    typeof buildServerSettingsPayload === "function"
      ? buildServerSettingsPayload(userId)
      : null;
  return { snapshot, entries: buildSyncRowEntries(snapshot, settingsPayload) };
}

function hasLocalSyncChanges(userId, state = loadSyncState()) {
  const { entries } = buildCurrentSyncEntries(userId);
  return collectChangedSyncEntries(entries, state.baseHashes).length > 0;
}

// Records that the local data now matches the server at `revision` for `userId`.
function acceptSyncBaseline(userId, revision, entries, write = safeSet) {
  const state = {
    ...createEmptySyncState(),
    ownerUserId: userId,
    acceptedRevision: normalizeSyncRevision(revision),
    baseHashes: buildSyncBaseHashes(entries),
  };
  if (!saveSyncState(state, write)) {
    throw createSyncError("storage_failed", "Could not save sync state.");
  }
  return state;
}
