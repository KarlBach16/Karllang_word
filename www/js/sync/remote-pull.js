// Remote read helpers. These functions do not write to localStorage.

const SYNC_PULL_PAGE_SIZE = 1000;
const SYNC_PULL_MAX_ATTEMPTS = 3;

let SYNC_PULL_PROMISE = null;
let SYNC_PULL_PROMISE_USER_ID = null;

// Pages are ordered by the table's primary key so rows with equal timestamps are
// neither skipped nor repeated across page boundaries.
async function fetchAllSyncRows(client, table, userId, options = {}) {
  const pageSize = options.pageSize || SYNC_PULL_PAGE_SIZE;
  const orderColumns = options.orderColumns || [];
  const rows = [];
  let from = 0;

  while (true) {
    let query = client
      .from(table)
      .select("*", { count: "exact" })
      .eq("user_id", userId);

    orderColumns.forEach((column) => {
      query = query.order(column, { ascending: true });
    });
    query = query.range(from, from + pageSize - 1);

    const { data, error, count } = await query;
    if (error) {
      throw error;
    }

    if (!Array.isArray(data)) throw createSyncError("incomplete_snapshot");
    rows.push(...data);
    from += data.length;
    if (Number.isSafeInteger(count)) {
      if (from === count) break;
      if (from > count || !data.length) throw createSyncError("incomplete_snapshot");
    } else if (!data.length) {
      break;
    }
  }

  return rows;
}

async function fetchSyncMetaRow(client, userId) {
  const { data, error } = await client
    .from("sync_meta")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

function getRemoteSyncRevision(remoteSnapshot) {
  const meta = remoteSnapshot?.syncMeta;
  if (!meta || !Object.prototype.hasOwnProperty.call(meta, "revision")) {
    return null;
  }
  return normalizeSyncRevision(meta.revision);
}

// Reads sync_meta before and after the table reads. If the revision moved, another
// device committed mid-read, so the read is retried to avoid a mixed snapshot.
async function fetchRemoteSyncSnapshot(userId = getCurrentAuthUserId(), options = {}) {
  if (SYNC_PULL_PROMISE && SYNC_PULL_PROMISE_USER_ID === userId) {
    return SYNC_PULL_PROMISE;
  }

  const client = getSupabaseClient();
  if (!client?.from) {
    throw createSyncError("client_unavailable", "Supabase client is not ready.");
  }
  if (!userId) {
    throw new Error("Sign in before fetching remote sync data.");
  }

  const pageSize = options.pageSize || SYNC_PULL_PAGE_SIZE;

  const pullPromise = (async () => {
    for (let attempt = 1; attempt <= SYNC_PULL_MAX_ATTEMPTS; attempt += 1) {
      const metaBefore = await fetchSyncMetaRow(client, userId);
      const [settings, wordProgress, languageStats, attendance] =
        await Promise.all([
          client
            .from("user_settings")
            .select("*")
            .eq("user_id", userId)
            .maybeSingle(),
          fetchAllSyncRows(client, "user_word_progress", userId, {
            orderColumns: ["study_lang", "word_id"],
            pageSize,
          }),
          fetchAllSyncRows(client, "user_language_stats", userId, {
            orderColumns: ["study_lang"],
            pageSize,
          }),
          fetchAllSyncRows(client, "user_attendance", userId, {
            orderColumns: ["date_key"],
            pageSize,
          }),
        ]);
      if (settings.error) throw settings.error;
      const metaAfter = await fetchSyncMetaRow(client, userId);

      const before = getRemoteSyncRevision({ syncMeta: metaBefore });
      const after = getRemoteSyncRevision({ syncMeta: metaAfter });
      if (before !== after && attempt < SYNC_PULL_MAX_ATTEMPTS) {
        continue;
      }
      if (before !== after) {
        throw createSyncError(
          "remote_changing",
          "Cloud data kept changing while it was being read.",
        );
      }

      const snapshot = {
        settings: settings.data || null,
        syncMeta: metaAfter,
        wordProgress,
        languageStats,
        attendance,
      };

      console.info("[sync] remote snapshot fetched.", {
        wordProgress: snapshot.wordProgress.length,
        languageStats: snapshot.languageStats.length,
        attendance: snapshot.attendance.length,
        hasSettings: !!snapshot.settings,
        revision: after,
      });

      return snapshot;
    }
    return null;
  })();

  SYNC_PULL_PROMISE = pullPromise;
  SYNC_PULL_PROMISE_USER_ID = userId;

  try {
    return await pullPromise;
  } finally {
    if (SYNC_PULL_PROMISE === pullPromise) {
      SYNC_PULL_PROMISE = null;
      SYNC_PULL_PROMISE_USER_ID = null;
    }
  }
}
