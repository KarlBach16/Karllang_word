// Quiet backup sync of local changes. Pull/merge remains explicit.
//
// A push runs only when the local data is linked to the signed-in account and
// no sync choice is pending. The server rejects the push if another device
// committed first; the user is then asked which data to keep.

const AUTO_SYNC_PUSH_DELAY_MS = 3500;
const AUTO_SYNC_RETRY_DELAY_MS = 30 * 1000;

let AUTO_SYNC_TIMER = null;
let AUTO_SYNC_SUPPRESS_DEPTH = 0;

function isAutoSyncSuppressed() {
  return AUTO_SYNC_SUPPRESS_DEPTH > 0;
}

function withAutoSyncSuppressed(callback) {
  AUTO_SYNC_SUPPRESS_DEPTH += 1;
  try {
    return callback();
  } finally {
    AUTO_SYNC_SUPPRESS_DEPTH = Math.max(0, AUTO_SYNC_SUPPRESS_DEPTH - 1);
  }
}

function resetAutoSyncState() {
  if (AUTO_SYNC_TIMER) {
    clearTimeout(AUTO_SYNC_TIMER);
    AUTO_SYNC_TIMER = null;
  }
}

function handleAutoSyncPushError(context, error) {
  if (!isSyncContextCurrent(context)) return;

  if (isSyncErrorCode(error, "checkpoint_failed")) {
    setAccountSyncStatus(...getSyncErrorStatus(error));
    return;
  }
  if (isSyncErrorCode(error, "sync_conflict")) {
    setSyncBlock("conflict", context.userId, error.remoteRevision ?? null);
    scheduleRemoteLocalDiffCheck("push_conflict", { immediate: true });
    return;
  }
  if (isSyncErrorCode(error, "server_upgrade_required")) {
    setSyncBlock("server_upgrade", context.userId);
    setAccountSyncStatus(
      "account.sync_server_update",
      "Sync is paused until the server is updated.",
    );
    return;
  }
  console.info("[sync] auto push failed; will retry.", error);
  scheduleAutoSyncPush("retry", { delayMs: AUTO_SYNC_RETRY_DELAY_MS, countChange: false });
}

async function performAutoSyncPush(reason = "change") {
  const context = captureSyncContext();
  if (!context.userId || isAutoSyncSuppressed()) return null;

  if (!canAutoPushForUser(context.userId)) {
    // Not linked yet (or a choice is pending): let the regular check decide
    // whether to show the sync choice instead of uploading.
    if (!getSyncBlock(context.userId)) {
      scheduleRemoteLocalDiffCheck("auto_push_unlinked", { force: true });
    }
    return null;
  }

  let changeSeqAtBuild = null;
  try {
    return await runSyncExclusive(async () => {
      if (
        !isSyncContextCurrent(context) ||
        isAutoSyncSuppressed() ||
        !canAutoPushForUser(context.userId)
      ) {
        return null;
      }
      changeSeqAtBuild = getLocalSyncChangeSeq();
      return pushLocalSyncChanges(context, { reason });
    });
  } catch (error) {
    handleAutoSyncPushError(context, error);
    return null;
  } finally {
    // Changes made while the push was in flight were not part of its snapshot.
    if (
      changeSeqAtBuild !== null &&
      getLocalSyncChangeSeq() !== changeSeqAtBuild &&
      isSyncContextCurrent(context) &&
      !AUTO_SYNC_TIMER
    ) {
      scheduleAutoSyncPush("changed_during_push", { countChange: false });
    }
  }
}

function scheduleAutoSyncPush(reason = "change", options = {}) {
  if (isAutoSyncSuppressed()) return;
  if (options.countChange !== false) {
    noteLocalSyncChange();
  }
  if (!getCurrentAuthUserId()) return;

  if (AUTO_SYNC_TIMER) {
    clearTimeout(AUTO_SYNC_TIMER);
  }

  AUTO_SYNC_TIMER = setTimeout(async () => {
    AUTO_SYNC_TIMER = null;
    await performAutoSyncPush(reason);
  }, options.delayMs ?? AUTO_SYNC_PUSH_DELAY_MS);
}
