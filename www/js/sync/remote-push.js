// Revision-checked push. Each batch goes through commit_sync_changes, which
// rejects it unless the server is still at the revision this device accepted.

const SYNC_PUSH_BATCH_SIZE = 200;
const SYNC_COMMIT_RPC = "commit_sync_changes";

function chunkSyncRows(rows, size = SYNC_PUSH_BATCH_SIZE) {
  const chunks = [];
  for (let idx = 0; idx < rows.length; idx += size) {
    chunks.push(rows.slice(idx, idx + size));
  }
  return chunks;
}

function getCurrentAuthUserId() {
  const state = typeof getAuthState === "function" ? getAuthState() : null;
  return state?.signedIn && state.user?.id ? state.user.id : null;
}

async function markFirstLocalPushComplete(client, userId) {
  const now = new Date().toISOString();
  const { error } = await client.from("sync_meta").upsert(
    {
      user_id: userId,
      schema_version: 1,
      first_migration_completed: true,
      first_migration_completed_at: now,
      last_pull_at: now,
      last_local_migration_at: now,
    },
    { onConflict: "user_id" },
  );

  if (error) {
    throw error;
  }
}

async function markSyncPullComplete(client, userId) {
  const now = new Date().toISOString();
  const { error } = await client.from("sync_meta").upsert(
    {
      user_id: userId,
      schema_version: 1,
      last_pull_at: now,
    },
    { onConflict: "user_id" },
  );

  if (error) {
    throw error;
  }
}

function isMissingSyncCommitRpc(error) {
  if (!error) return false;
  if (error.code === "PGRST202" || error.code === "42883") return true;
  const message = String(error.message || "");
  return message.includes(SYNC_COMMIT_RPC) && /not find|does not exist/i.test(message);
}

// Settings ride with the first batch; every batch carries at most `size` rows.
function buildSyncCommitBatches(changedEntries, options = {}) {
  const size = options.batchSize || SYNC_PUSH_BATCH_SIZE;
  const settingsEntry =
    changedEntries.find((entry) => entry.table === "settings") || null;
  const rowEntries = changedEntries.filter((entry) => entry.table !== "settings");
  const batches = chunkSyncRows(rowEntries, size).map((entries) => ({ entries }));

  if (batches.length === 0 && (settingsEntry || options.forceCommit)) {
    batches.push({ entries: [] });
  }
  if (settingsEntry && batches.length > 0) {
    batches[0].entries = [settingsEntry, ...batches[0].entries];
  }
  return batches;
}

function buildSyncCommitParams(userId, expectedRevision, batch, options) {
  const params = {
    p_user_id: userId,
    p_expected_revision: expectedRevision,
    p_device_id: getSyncDeviceId(),
    p_settings: null,
    p_word_progress: [],
    p_language_stats: [],
    p_attendance: [],
    p_mark_first_migration: options.markFirstMigration === true,
    p_final: options.final === true,
  };

  batch.entries.forEach((entry) => {
    if (entry.table === "settings") params.p_settings = entry.row;
    if (entry.table === "wordProgress") params.p_word_progress.push(entry.row);
    if (entry.table === "languageStats") params.p_language_stats.push(entry.row);
    if (entry.table === "attendance") params.p_attendance.push(entry.row);
  });

  return params;
}

async function commitSyncBatch(client, params) {
  const { data, error } = await client.rpc(SYNC_COMMIT_RPC, params);
  if (error) {
    if (isMissingSyncCommitRpc(error)) {
      throw createSyncError(
        "server_upgrade_required",
        "Server sync revision support is not installed.",
        { cause: error },
      );
    }
    throw error;
  }

  const status = data?.status;
  if (status === "committed") {
    const revision = normalizeSyncRevision(data.revision);
    if (revision === null) {
      throw createSyncError("invalid_response", "Commit returned no revision.");
    }
    return revision;
  }
  if (status === "conflict") {
    throw createSyncError("sync_conflict", "Server data changed on another device.", {
      remoteRevision: normalizeSyncRevision(data.revision),
    });
  }
  if (status === "user_mismatch") {
    throw createSyncError("context_changed", "Signed-in account changed during sync.");
  }
  throw createSyncError("invalid_response", "Unexpected commit response.");
}

// Pushes rows that changed since the accepted baseline for `context.userId`.
// Explicit uploads supply a proposed baseline. Otherwise use the linked owner. After each
// committed batch the accepted revision and fingerprints are saved, so a
// failure part-way leaves the remaining rows marked as changed for a retry.
async function pushLocalSyncChanges(context, options = {}) {
  requireHealthySyncStorage();
  const client = getSupabaseClient();
  if (!client?.rpc) {
    throw createSyncError("client_unavailable", "Supabase client is not ready.");
  }
  if (!isSyncContextCurrent(context)) {
    throw createSyncError("context_changed", "Signed-in account changed during sync.");
  }

  const userId = context.userId;
  const state = options.initialState || loadSyncState();
  if (state.ownerUserId !== userId || state.acceptedRevision === null) {
    throw createSyncError("not_linked", "Local data is not linked to this account.");
  }

  const { entries } = buildCurrentSyncEntries(userId);
  const changed = collectChangedSyncEntries(entries, state.baseHashes);
  const markFirstMigration = state.pendingFirstMigration === true;
  const batches = buildSyncCommitBatches(changed, {
    batchSize: options.batchSize,
    forceCommit: markFirstMigration,
  });
  const totalRows = changed.length;
  let committedRows = 0;

  for (let idx = 0; idx < batches.length; idx += 1) {
    if (!isSyncContextCurrent(context)) {
      throw createSyncError("context_changed", "Signed-in account changed during sync.", {
        committedRows,
        totalRows,
      });
    }

    const batch = batches[idx];
    const final = idx === batches.length - 1;
    let revision;
    try {
      revision = await commitSyncBatch(
        client,
        buildSyncCommitParams(userId, state.acceptedRevision, batch, {
          final,
          markFirstMigration,
        }),
      );
    } catch (error) {
      error.committedRows = committedRows;
      error.totalRows = totalRows;
      throw error;
    }

    // A different profile may now be active. Never checkpoint into it.
    if (!isSyncContextCurrent(context)) throw createSyncError("context_changed");
    state.acceptedRevision = revision;
    batch.entries.forEach((entry) => {
      state.baseHashes[entry.key] = entry.hash;
    });
    if (final && markFirstMigration) {
      state.pendingFirstMigration = false;
    }
    committedRows += batch.entries.length;
    if (!saveSyncState(state)) {
      setSyncBlock("checkpoint_failed", userId, revision);
      scheduleRemoteLocalDiffCheck("checkpoint_failed", { immediate: true });
      throw createSyncError("checkpoint_failed", "Local sync checkpoint failed.", { committedRows, totalRows });
    }
    if (typeof options.onBatchCommitted === "function") {
      options.onBatchCommitted(revision);
    }
  }

  const summary = {
    rows: committedRows,
    batches: batches.length,
    revision: state.acceptedRevision,
  };
  if (batches.length > 0) {
    console.info("[sync] local changes pushed.", { reason: options.reason, ...summary });
  }
  return summary;
}
