// Sync choice UI. No automatic overwrite is performed.
//
// "Upload this device" is a device-priority merge: rows this device has replace
// the same rows in the cloud, and rows that exist only in the cloud are kept
// there. "Download cloud data" backs up this device, then replaces its learning
// data with the cloud copy.

let FIRST_SYNC_CONTROLS_READY = false;
let FIRST_SYNC_PANEL_MODE = "first";
let FIRST_SYNC_DETAIL_KEY = "account.sync_conflict_detail";
let FIRST_SYNC_DETAIL_FALLBACK = "Choose how to sync your learning data.";
let FIRST_SYNC_SHOW_HINT = false;
let FIRST_SYNC_CHOICE = null;
let FIRST_SYNC_ACTION_RUNNING = false;

function countLocalSyncData(snapshot) {
  const data = snapshot || {};
  return (
    (data.wordProgress || []).length +
    (data.languageStats || []).length +
    (data.attendance || []).length
  );
}

function countRemoteSyncData(snapshot) {
  const data = snapshot || {};
  return (
    (data.wordProgress || []).length +
    (data.languageStats || []).length +
    (data.attendance || []).length
  );
}

function setFirstSyncPanelVisible(visible) {
  if (DOM.accountSyncPanel) {
    DOM.accountSyncPanel.hidden = !visible;
  }
}

function setFirstSyncPanelText(detailKey, fallback, options = {}) {
  FIRST_SYNC_DETAIL_KEY = detailKey;
  FIRST_SYNC_DETAIL_FALLBACK = fallback;
  FIRST_SYNC_SHOW_HINT = options.hint === true;
  if (DOM.accountSyncDetail) {
    const detail = trKey(detailKey, fallback);
    DOM.accountSyncDetail.textContent = FIRST_SYNC_SHOW_HINT
      ? `${detail} ${trKey(
          "account.sync_choice_hint",
          "Upload replaces matching cloud records and keeps cloud-only records. Download backs up this device first.",
        )}`
      : detail;
  }
  if (DOM.accountSyncUploadBtn) {
    DOM.accountSyncUploadBtn.textContent = trKey(
      "account.sync_upload",
      "Upload this device",
    );
  }
  if (DOM.accountSyncDownloadBtn) {
    DOM.accountSyncDownloadBtn.textContent = trKey(
      "account.sync_download",
      "Download cloud data",
    );
  }
}

function refreshFirstSyncPanelTranslations() {
  setFirstSyncPanelText(FIRST_SYNC_DETAIL_KEY, FIRST_SYNC_DETAIL_FALLBACK, {
    hint: FIRST_SYNC_SHOW_HINT,
  });
}

function setFirstSyncActionsVisible({ upload = true, download = true } = {}) {
  if (DOM.accountSyncUploadBtn) {
    DOM.accountSyncUploadBtn.hidden = !upload;
  }
  if (DOM.accountSyncDownloadBtn) {
    DOM.accountSyncDownloadBtn.hidden = !download;
  }
}

function setFirstSyncButtonsDisabled(disabled) {
  if (DOM.accountSyncUploadBtn) DOM.accountSyncUploadBtn.disabled = disabled;
  if (DOM.accountSyncDownloadBtn) DOM.accountSyncDownloadBtn.disabled = disabled;
}

function bindFirstSyncControls() {
  if (FIRST_SYNC_CONTROLS_READY) return;
  FIRST_SYNC_CONTROLS_READY = true;

  if (DOM.accountSyncUploadBtn) {
    DOM.accountSyncUploadBtn.addEventListener("click", async () => {
      await runFirstSyncUpload();
    });
  }

  if (DOM.accountSyncDownloadBtn) {
    DOM.accountSyncDownloadBtn.addEventListener("click", async () => {
      await runFirstSyncDownload();
    });
  }
}

function hideSyncChoice() {
  FIRST_SYNC_CHOICE = null;
  FIRST_SYNC_PANEL_MODE = "first";
  setFirstSyncPanelVisible(false);
}

function resetFirstSyncPanelState() {
  FIRST_SYNC_ACTION_RUNNING = false;
  hideSyncChoice();
  setFirstSyncButtonsDisabled(false);
}

// Re-evaluates sync state for the signed-in user (or hides the panel when
// signed out). The panel is shown by the evaluation when a choice is needed.
async function refreshFirstSyncPanel() {
  bindFirstSyncControls();

  if (!getCurrentAuthUserId()) {
    resetFirstSyncPanelState();
    return null;
  }

  try {
    return await checkRemoteLocalSyncDiff({ reason: "refresh" });
  } catch (error) {
    console.warn("[sync] sync status check failed.", error);
    return null;
  }
}

function showFirstSyncChoice({ localCount, remoteCount, otherOwner, remoteRevision }) {
  bindFirstSyncControls();
  FIRST_SYNC_PANEL_MODE = "first";
  FIRST_SYNC_CHOICE = { kind: "first", remoteRevision };

  if (localCount > 0 && remoteCount > 0) {
    setFirstSyncPanelText(
      otherOwner ? "account.sync_other_account_detail" : "account.sync_conflict_detail",
      otherOwner
        ? "This device has learning data from another account. Choose which data to keep."
        : "Choose which learning data to keep for the first sync.",
      { hint: true },
    );
    setFirstSyncActionsVisible({ upload: true, download: true });
  } else if (localCount > 0) {
    setFirstSyncPanelText(
      otherOwner ? "account.sync_other_account_detail" : "account.sync_upload_detail",
      otherOwner
        ? "This device has learning data from another account. Choose which data to keep."
        : "Upload this device's learning data to the cloud.",
    );
    setFirstSyncActionsVisible({ upload: true, download: false });
  } else {
    setFirstSyncPanelText(
      "account.sync_download_detail",
      "Download cloud learning data to this device.",
    );
    setFirstSyncActionsVisible({ upload: false, download: true });
  }
  setFirstSyncButtonsDisabled(FIRST_SYNC_ACTION_RUNNING);
  setFirstSyncPanelVisible(true);
}

const SYNC_CHOICE_TEXT = {
  unlinked: [
    "account.sync_changed_detail",
    "Cloud data differs from this device. Choose which data to keep.",
  ],
  other_account: [
    "account.sync_other_account_detail",
    "This device has learning data from another account. Choose which data to keep.",
  ],
  conflict: [
    "account.sync_both_changed_detail",
    "Learning data changed on this device and on another device. Choose which data to keep.",
  ],
  remote_newer: [
    "account.sync_remote_newer_detail",
    "Another device saved newer learning data. Download it to this device.",
  ],
};

function showPostMigrationSyncChoice({ kind = "unlinked", remoteRevision = null } = {}) {
  bindFirstSyncControls();
  FIRST_SYNC_PANEL_MODE = "post_migration";
  FIRST_SYNC_CHOICE = { kind, remoteRevision };
  const [key, fallback] = SYNC_CHOICE_TEXT[kind] || SYNC_CHOICE_TEXT.unlinked;
  setFirstSyncPanelText(key, fallback, { hint: true });
  setFirstSyncActionsVisible({ upload: true, download: true });
  setFirstSyncButtonsDisabled(FIRST_SYNC_ACTION_RUNNING);
  setFirstSyncPanelVisible(true);
}

function restoreSyncChoiceAfterError(error) {
  setAccountSyncStatus(...getSyncErrorStatus(error));
  refreshFirstSyncPanelTranslations();
  setFirstSyncButtonsDisabled(false);
  setFirstSyncPanelVisible(!!FIRST_SYNC_CHOICE);
}

function finishSyncChoice() {
  clearSyncBlock();
  hideSyncChoice();
  setFirstSyncButtonsDisabled(false);
  resetRemoteLocalDiffState();
  setAccountSyncStatus("account.sync_done", "Sync complete.");
}

async function runSyncChoiceAction(action) {
  const context = captureSyncContext();
  if (!context.userId || FIRST_SYNC_ACTION_RUNNING) return null;

  FIRST_SYNC_ACTION_RUNNING = true;
  setFirstSyncButtonsDisabled(true);
  setAccountSyncStatus(null, "");
  if (DOM.accountSyncDetail) {
    DOM.accountSyncDetail.textContent = trKey("account.sync_working", "Syncing...");
  }

  try {
    const summary = await runSyncExclusive(async () => {
      if (!isSyncContextCurrent(context)) {
        throw createSyncError("context_changed", "Signed-in account changed.");
      }
      requireHealthySyncStorage();
      return action(context);
    });
    if (!isSyncContextCurrent(context)) return null;
    finishSyncChoice();
    return summary;
  } catch (error) {
    if (!isSyncContextCurrent(context)) return null;
    console.warn("[sync] sync choice failed.", error);
    if (isSyncErrorCode(error, "sync_conflict")) {
      // Another device committed after the choice was shown: re-check and ask again.
      scheduleRemoteLocalDiffCheck("choice_conflict", { immediate: true });
    }
    restoreSyncChoiceAfterError(error);
    return null;
  } finally {
    if (isSyncContextCurrent(context)) FIRST_SYNC_ACTION_RUNNING = false;
  }
}

// Links local data to the account and uploads every local row, checked against
// the server revision the user saw when choosing.
async function runFirstSyncUpload() {
  return runSyncChoiceAction(async (context) => {
    const choice = FIRST_SYNC_CHOICE || {};
    const expectedRevision = normalizeSyncRevision(choice.remoteRevision);
    if (expectedRevision === null) {
      throw createSyncError("stale_choice", "Sync choice needs a fresh check.");
    }

    const state = {
      ...createEmptySyncState(),
      ownerUserId: context.userId,
      acceptedRevision: expectedRevision,
      baseHashes: {},
      pendingFirstMigration: choice.kind === "first",
    };
    // Only a confirmed commit may advance ownership or a checkpoint.
    return pushLocalSyncChanges(context, {
      initialState: state,
      reason: "upload_choice",
      onBatchCommitted: (revision) => {
        if (FIRST_SYNC_CHOICE) FIRST_SYNC_CHOICE.remoteRevision = revision;
      },
    });
  });
}

// Replaces local learning data with the cloud copy (after a verified backup) and
// records the cloud revision as accepted.
async function runFirstSyncDownload() {
  const changeSeq = getLocalSyncChangeSeq();
  return runSyncChoiceAction(async (context) => {
    const markFirst = (FIRST_SYNC_CHOICE || {}).kind === "first";
    const remoteSnapshot = await fetchRemoteSyncSnapshot(context.userId);
    if (!isSyncContextCurrent(context)) {
      throw createSyncError("context_changed", "Signed-in account changed.");
    }
    const remoteRevision = getRemoteSyncRevision(remoteSnapshot);
    if (remoteRevision === null) {
      throw createSyncError(
        "server_upgrade_required",
        "Server sync revision support is not installed.",
      );
    }

    if (changeSeq !== getLocalSyncChangeSeq() || TRAINING_MODE_ACTIVE ||
        APP_STATE.currentView === "wordDrop" || APP_STATE.phase === "QUESTION" ||
        APP_STATE.phase === "ANSWER" || APP_STATE.queue.length) {
      throw createSyncError("local_changed");
    }
    const summary = applyRemoteLocalPreview(buildRemoteLocalPreview(remoteSnapshot), {
      userId: context.userId, revision: remoteRevision,
    });

    const client = getSupabaseClient();
    if (markFirst) {
      await markFirstLocalPushComplete(client, context.userId);
    } else {
      await markSyncPullComplete(client, context.userId);
    }
    return summary;
  });
}
