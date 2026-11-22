// Loads the real KarlLang classic scripts into an isolated VM context with an
// in-memory localStorage, stub DOM elements and controllable timers.

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "../..");

const SYNC_APP_SCRIPTS = [
  "www/js/core/storage.js",
  "www/js/core/supabase-client.js",
  "www/js/app/settings.js",
  "www/script.js",
  "www/js/features/reminders.js",
  "www/js/study/srs.js",
  "www/js/study/word-stats.js",
  "www/js/features/stats-summary.js",
  "www/js/sync/sync-state.js",
  "www/js/sync/local-mappers.js",
  "www/js/sync/remote-push.js",
  "www/js/sync/remote-pull.js",
  "www/js/sync/remote-mappers.js",
  "www/js/sync/local-apply.js",
  "www/js/sync/first-sync.js",
  "www/js/sync/auto-sync.js",
  "www/js/sync/remote-diff.js",
  "www/js/features/auth.js",
];

// Map-backed Storage. `maxChars` simulates a quota; `failWrite(key, value)`
// returning true makes that write throw.
function createMemoryStorage({ maxChars = Infinity, failWrite = null } = {}) {
  const data = new Map();
  const size = () => {
    let total = 0;
    data.forEach((value, key) => {
      total += key.length + value.length;
    });
    return total;
  };
  const storage = {
    data,
    maxChars,
    failWrite,
    get length() {
      return data.size;
    },
    key(index) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      const text = String(value);
      if (storage.failWrite && storage.failWrite(key, text)) {
        throw new Error("QuotaExceededError (simulated)");
      }
      const previous = data.has(key) ? key.length + data.get(key).length : 0;
      if (size() - previous + key.length + text.length > storage.maxChars) {
        throw new Error("QuotaExceededError (simulated)");
      }
      data.set(key, text);
    },
    removeItem(key) {
      data.delete(key);
    },
    clear() {
      data.clear();
    },
    usedChars: size,
    snapshot() {
      return Object.fromEntries(data);
    },
  };
  return storage;
}

function createElement() {
  const listeners = {};
  return {
    hidden: false,
    disabled: false,
    textContent: "",
    style: {},
    attributes: {},
    addEventListener(type, listener) {
      (listeners[type] ||= []).push(listener);
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    click() {
      return Promise.all((listeners.click || []).map((listener) => listener()));
    },
  };
}

const DOM_IDS = [
  "accountSyncCheckBtn",
  "accountSyncStatus",
  "accountSyncPanel",
  "accountSyncDetail",
  "accountSyncUploadBtn",
  "accountSyncDownloadBtn",
  "accountStatusText",
  "accountStatusDetail",
  "accountGoogleLoginBtn",
  "accountAppleLoginBtn",
  "accountSignOutBtn",
  "accountSyncSection",
  "accountSyncSectionTitle",
];

// Timers never fire on their own; tests advance them explicitly.
function createManualTimers() {
  let nextId = 1;
  let now = 0;
  const pending = new Map();
  return {
    setTimeout(fn, delay = 0) {
      const id = nextId++;
      pending.set(id, { fn, at: now + Math.max(0, Number(delay) || 0) });
      return id;
    },
    clearTimeout(id) {
      pending.delete(id);
    },
    pendingCount() {
      return pending.size;
    },
    // Fires every timer due within `ms` (in due order), including ones they add.
    advance(ms = Infinity) {
      const limit = now + ms;
      let fired = 0;
      while (true) {
        let nextEntry = null;
        pending.forEach((entry, id) => {
          if (entry.at <= limit && (!nextEntry || entry.at < nextEntry[1].at)) {
            nextEntry = [id, entry];
          }
        });
        if (!nextEntry) break;
        const [id, entry] = nextEntry;
        pending.delete(id);
        now = Math.max(now, entry.at);
        entry.fn();
        fired += 1;
      }
      if (Number.isFinite(limit)) now = limit;
      return fired;
    },
  };
}

function createAppContext({ storage = createMemoryStorage(), client = null } = {}) {
  const timers = createManualTimers();
  const DOM = Object.fromEntries(DOM_IDS.map((id) => [id, createElement()]));
  DOM.accountSyncPanel.hidden = true;
  const quiet = { log() {}, info() {}, warn() {}, error() {}, debug() {} };

  const window = {
    localStorage: storage,
    addEventListener() {},
    location: { origin: "http://localhost", pathname: "/" },
    supabase: client ? { createClient: () => client } : undefined,
  };

  const context = vm.createContext({
    window,
    localStorage: storage,
    document: { addEventListener() {}, visibilityState: "visible" },
    navigator: { language: "en" },
    console: process.env.KARLLANG_TEST_LOGS ? console : quiet,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    crypto: globalThis.crypto,
    DOM,
    NativeApp: null,
    MutationObserver: undefined,
    // UI refreshers called after applying cloud data; not under test here.
    trKey: (_key, fallback) => fallback,
    hydrateSettingsToUI() {},
    refreshUiLangSelectLabels() {},
    applyTranslations() {},
    updateCefrProgress() {},
    updateStudyStartSummary() {},
    renderAttendance() {},
    showReadyState() {},
    clearStudyWordSetCache() {},
    isNativePlatform: () => false,
  });

  for (const file of SYNC_APP_SCRIPTS) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), "utf8"), context, {
      filename: file,
    });
  }

  const run = (code) => vm.runInContext(code, context);

  // Lets promises and PGlite work settle, firing due timers in between, until
  // `promise` (optional) settles and nothing is left to do, or until `until()`
  // returns true.
  async function drive(
    promise,
    { advanceTimers = true, maxRounds = 2000, until = null } = {},
  ) {
    let settled = !promise;
    let result;
    let failure;
    if (promise) {
      promise.then(
        (value) => {
          settled = true;
          result = value;
        },
        (error) => {
          settled = true;
          failure = error;
        },
      );
    }
    let idleRounds = 0;
    for (let round = 0; round < maxRounds; round += 1) {
      await new Promise((resolve) => setImmediate(resolve));
      if (until && until()) return undefined;
      const fired = advanceTimers ? timers.advance() : 0;
      if (until) continue;
      if (settled && fired === 0) {
        idleRounds += 1;
        if (idleRounds > 20) break;
      } else {
        idleRounds = 0;
      }
    }
    if (until) throw new Error("drive(): condition was not reached");
    if (!settled) throw new Error("drive(): promise did not settle");
    if (failure) throw failure;
    return result;
  }

  return { context, run, storage, timers, DOM, client, drive };
}

module.exports = {
  ROOT,
  createAppContext,
  createMemoryStorage,
  createManualTimers,
};
