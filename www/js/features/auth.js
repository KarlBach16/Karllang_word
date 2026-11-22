// Supabase Auth integration. Sync is added in later steps.

let AUTH_STATE = {
  ready: false,
  signedIn: false,
  user: null,
  reason: "not_checked",
};

let AUTH_CONTROLS_READY = false;
let AUTH_LISTENER_READY = false;
let AUTH_SERVER_BOOTSTRAPPED_USER_ID = null;
let AUTH_SERVER_BOOTSTRAP_PROMISE = null;
let AUTH_DEEP_LINK_READY = false;

const AUTH_NATIVE_REDIRECT_URL = "com.karllang.app://auth/callback";
const NativeBrowser = window.Capacitor
  ? (window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) ||
    window.Capacitor.Browser ||
    null
  : null;

function isNativeAuthRuntime() {
  return !!window.Capacitor?.isNativePlatform?.();
}

function getAuthRedirectUrl() {
  if (isNativeAuthRuntime()) {
    return AUTH_NATIVE_REDIRECT_URL;
  }
  return `${window.location.origin}${window.location.pathname}`;
}

function getValidAuthReturnView(view) {
  const allowed = ["study", "user", "training", "words", "settings"];
  return allowed.includes(view) ? view : "settings";
}

function saveAuthReturnView(viewOverride) {
  const view = getValidAuthReturnView(viewOverride || APP_STATE.currentView);
  safeSet(STORAGE_KEYS.AUTH_RETURN_VIEW, view);
}

function consumeAuthReturnView() {
  const view = getValidAuthReturnView(safeGet(STORAGE_KEYS.AUTH_RETURN_VIEW));
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.removeItem(STORAGE_KEYS.AUTH_RETURN_VIEW);
  }
  return view;
}

function hasAuthReturnView() {
  return !!safeGet(STORAGE_KEYS.AUTH_RETURN_VIEW);
}

function initAuth() {
  bindAuthControls();
  bindAuthDeepLinkHandler();
  subscribeAuthChanges();
  return refreshAuthState();
}

function bindAuthDeepLinkHandler() {
  if (AUTH_DEEP_LINK_READY) return;
  if (!NativeApp || typeof NativeApp.addListener !== "function") return;

  AUTH_DEEP_LINK_READY = true;
  NativeApp.addListener("appUrlOpen", ({ url }) => {
    handleAuthCallbackUrl(url);
  });
}

function bindAuthControls() {
  if (AUTH_CONTROLS_READY) return;
  AUTH_CONTROLS_READY = true;
  window.addEventListener("offline", renderAuthState);
  window.addEventListener("online", () => {
    renderAuthState();
    scheduleRemoteLocalDiffCheck("online", { immediate: true });
  });

  if (DOM.accountGoogleLoginBtn) {
    DOM.accountGoogleLoginBtn.addEventListener("click", () => {
      signInWithProvider("google");
    });
  }

  if (DOM.accountAppleLoginBtn) {
    DOM.accountAppleLoginBtn.addEventListener("click", () => {
      signInWithProvider("apple");
    });
  }

  if (DOM.accountSignOutBtn) {
    DOM.accountSignOutBtn.addEventListener("click", () => {
      signOut();
    });
  }

  if (DOM.accountSyncCheckBtn) {
    DOM.accountSyncCheckBtn.addEventListener("click", () => {
      runManualRemoteSyncCheck();
    });
  }
}

// Every auth state change goes through here. When the signed-in account changes
// (sign-in, sign-out, switch), pending sync work for the previous account is
// invalidated so its late results are not applied or displayed.
function setAuthState(nextState) {
  const previousUserId = AUTH_STATE.signedIn ? AUTH_STATE.user?.id || null : null;
  AUTH_STATE = nextState;
  const nextUserId = AUTH_STATE.signedIn ? AUTH_STATE.user?.id || null : null;

  if (previousUserId !== nextUserId) {
    bumpSyncAuthGeneration();
    resetAutoSyncState();
    resetRemoteLocalDiffState();
    resetFirstSyncPanelState();
  }
}

function subscribeAuthChanges() {
  if (AUTH_LISTENER_READY) return;

  const client = getSupabaseClient();
  if (!client?.auth?.onAuthStateChange) return;

  AUTH_LISTENER_READY = true;
  client.auth.onAuthStateChange((_event, session) => {
    setAuthState({
      ready: true,
      signedIn: !!session?.user,
      user: session?.user || null,
      reason: session?.user ? "signed_in" : "guest",
    });
    renderAuthState();
    startSyncForAuthState("auth_state_change");
  });
}

// Server records are prepared first; the sync check then runs only if the same
// account is still signed in.
function startSyncForAuthState(reason) {
  const context = captureSyncContext();
  if (!context.userId) {
    refreshFirstSyncPanel();
    return;
  }
  const user = AUTH_STATE.user;
  ensureAuthServerRecords(user).then(() => {
    if (!isSyncContextCurrent(context)) return;
    scheduleRemoteLocalDiffCheck(reason, { delayMs: 0 });
  });
}

async function refreshAuthState() {
  const client = getSupabaseClient();
  if (!client?.auth?.getSession) {
    setAuthState({
      ready: false,
      signedIn: false,
      user: null,
      reason: "supabase_unavailable",
    });
    renderAuthState();
    return AUTH_STATE;
  }

  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      setAuthState({
        ready: false,
        signedIn: false,
        user: null,
        reason: "session_error",
        error,
      });
      console.warn("[auth] session check failed.", error);
    } else {
      const session = data?.session || null;
      setAuthState({
        ready: true,
        signedIn: !!session?.user,
        user: session?.user || null,
        reason: session?.user ? "signed_in" : "guest",
      });
      startSyncForAuthState("session_restore");
    }
  } catch (error) {
    setAuthState({
      ready: false,
      signedIn: false,
      user: null,
      reason: "session_check_failed",
      error,
    });
    console.warn("[auth] session check failed.", error);
  }

  renderAuthState();
  return AUTH_STATE;
}

function offlineAccountMessage() {
  return trKey("account.offline", "Offline. Reconnect to sign in or sync and try again.");
}

async function signInWithProvider(provider) {
  if (navigator.onLine === false) {
    window.alert(offlineAccountMessage());
    return;
  }
  const client = getSupabaseClient();
  if (!client?.auth?.signInWithOAuth) {
    console.warn("[auth] Supabase auth is unavailable.");
    return;
  }

  if (DOM.accountGoogleLoginBtn) {
    DOM.accountGoogleLoginBtn.disabled = true;
  }
  if (DOM.accountAppleLoginBtn) {
    DOM.accountAppleLoginBtn.disabled = true;
  }

  saveAuthReturnView();
  const redirectTo = getAuthRedirectUrl();
  const { data, error } = await client.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: isNativeAuthRuntime(),
    },
  });

  if (error) {
    console.warn(`[auth] ${provider} sign-in failed.`, error);
    renderAuthState();
    return;
  }

  if (isNativeAuthRuntime() && data?.url) {
    if (NativeBrowser?.open) {
      await NativeBrowser.open({ url: data.url });
    } else {
      window.location.href = data.url;
    }
  }
}

function parseAuthCallbackParams(url) {
  if (!url) return null;

  let parsed;
  try {
    parsed = new URL(url);
  } catch (error) {
    console.warn("[auth] invalid callback URL.", error);
    return null;
  }

  const params = new URLSearchParams(parsed.search);
  if (parsed.hash) {
    const hash = parsed.hash.startsWith("#")
      ? parsed.hash.slice(1)
      : parsed.hash;
    const hashParams = new URLSearchParams(hash);
    hashParams.forEach((value, key) => {
      if (!params.has(key)) {
        params.set(key, value);
      }
    });
  }

  return params;
}

async function handleAuthCallbackUrl(url) {
  if (!url || !url.startsWith(AUTH_NATIVE_REDIRECT_URL)) return;

  if (NativeBrowser?.close) {
    NativeBrowser.close().catch((error) => {
      console.warn("[auth] native browser close failed.", error);
    });
  }

  const client = getSupabaseClient();
  if (!client?.auth) return;

  const params = parseAuthCallbackParams(url);
  if (!params) return;

  const error = params.get("error") || params.get("error_code");
  if (error) {
    console.warn("[auth] native OAuth callback error.", {
      error,
      description: params.get("error_description"),
    });
    renderAuthState();
    return;
  }

  try {
    const code = params.get("code");
    if (code && typeof client.auth.exchangeCodeForSession === "function") {
      const { error: exchangeError } = await client.auth.exchangeCodeForSession(
        code,
      );
      if (exchangeError) throw exchangeError;
    } else {
      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      if (
        accessToken &&
        refreshToken &&
        typeof client.auth.setSession === "function"
      ) {
        const { error: sessionError } = await client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessionError) throw sessionError;
      }
    }
    await refreshAuthState();
    if (typeof enterKarlLangAppFromAuthReturn === "function") {
      enterKarlLangAppFromAuthReturn();
    }
  } catch (callbackError) {
    console.warn("[auth] native OAuth callback failed.", callbackError);
    renderAuthState();
  }
}

function signInWithGoogle() {
  return signInWithProvider("google");
}

function signInWithApple() {
  return signInWithProvider("apple");
}

async function signOut() {
  const client = getSupabaseClient();
  if (!client?.auth?.signOut) {
    console.warn("[auth] Supabase auth is unavailable.");
    return;
  }

  if (DOM.accountSignOutBtn) {
    DOM.accountSignOutBtn.disabled = true;
  }

  // Local learning data is kept on sign-out. It stays linked to the account that
  // owned it, so a different account signing in later is asked before any upload.
  const { error } = await client.auth.signOut();
  if (error) {
    console.warn("[auth] sign-out failed.", error);
  }

  await refreshAuthState();
}

function normalizeServerCefr(value) {
  const cefr = (value || "A1").toString();
  if (cefr.toLowerCase() === "all") return "all";
  const upper = cefr.toUpperCase();
  return ["A1", "A2", "B1", "B2"].includes(upper) ? upper : "A1";
}

function normalizeServerGoal(value) {
  const parsed = parseInt(value, 10);
  return [5, 10, 20, 30, 50].includes(parsed) ? parsed : 5;
}

function buildServerSettingsPayload(userId, settings = SETTINGS) {
  const mode = normalizeStudyMode(settings.mode);
  return {
    user_id: userId,
    ui_lang: UI_LANG_CODES.includes(settings.uiLang) ? settings.uiLang : "en",
    study_lang: ALLOWED_STUDY_LANGS.includes(settings.studyLang)
      ? settings.studyLang
      : "de",
    mode,
    goal_typing: normalizeServerGoal(settings.goalTyping),
    goal_card: normalizeServerGoal(settings.goalCard || settings.goalTyping),
    new_word_cefr: normalizeServerCefr(settings.newWordCefr),
    new_word_category: settings.newWordCategory || "all",
    sound_enabled: settings.soundEnabled !== false,
    haptic_enabled: settings.hapticEnabled !== false,
    reminder_enabled: settings.studyReminderEnabled === true,
    reminder_time: normalizeReminderTime(settings.studyReminderTime),
  };
}

async function ensureAuthServerRecords(user) {
  const client = getSupabaseClient();
  if (!client?.from || !user?.id) return false;

  if (AUTH_SERVER_BOOTSTRAPPED_USER_ID === user.id) {
    return true;
  }
  if (AUTH_SERVER_BOOTSTRAP_PROMISE) {
    return AUTH_SERVER_BOOTSTRAP_PROMISE;
  }

  AUTH_SERVER_BOOTSTRAP_PROMISE = upsertAuthServerRecords(client, user)
    .then(() => {
      AUTH_SERVER_BOOTSTRAPPED_USER_ID = user.id;
      AUTH_SERVER_BOOTSTRAP_PROMISE = null;
      console.info("[auth] server account records ready.");
      return true;
    })
    .catch((error) => {
      AUTH_SERVER_BOOTSTRAP_PROMISE = null;
      console.warn("[auth] server account record upsert failed.", error);
      return false;
    });

  return AUTH_SERVER_BOOTSTRAP_PROMISE;
}

async function upsertAuthServerRecords(client, user) {
  const now = new Date().toISOString();
  const settingsPayload = buildServerSettingsPayload(user.id);

  const operations = [
    client
      .from("profiles")
      .upsert({ id: user.id, last_seen_at: now }, { onConflict: "id" }),
    client
      .from("user_settings")
      .upsert(settingsPayload, {
        onConflict: "user_id",
        ignoreDuplicates: true,
      }),
    client.from("sync_meta").upsert(
      {
        user_id: user.id,
        schema_version: 1,
      },
      {
        onConflict: "user_id",
        ignoreDuplicates: true,
      },
    ),
  ];

  const results = await Promise.all(operations);
  const failed = results.find((result) => result.error);
  if (failed?.error) {
    throw failed.error;
  }
}

function getAuthState() {
  return { ...AUTH_STATE };
}

function renderAuthState() {
  if (!DOM.accountStatusText || !DOM.accountStatusDetail) return;

  if (AUTH_STATE.signedIn) {
    DOM.accountStatusText.textContent = trKey("account.status_signed_in", "Signed in");
    DOM.accountStatusDetail.textContent = "";
  } else {
    DOM.accountStatusText.textContent = trKey("account.status_guest", "Guest mode");
    DOM.accountStatusDetail.textContent = trKey(
      "account.status_local_only",
      "Learning data is stored on this device.",
    );
  }

  if (navigator.onLine === false) DOM.accountStatusDetail.textContent = offlineAccountMessage();

  if (DOM.accountGoogleLoginBtn) {
    DOM.accountGoogleLoginBtn.hidden = AUTH_STATE.signedIn;
    DOM.accountGoogleLoginBtn.disabled = AUTH_STATE.signedIn;
    DOM.accountGoogleLoginBtn.textContent = trKey(
      "account.sign_in_google",
      "Sign in with Google",
    );
  }

  if (DOM.accountAppleLoginBtn) {
    DOM.accountAppleLoginBtn.hidden = AUTH_STATE.signedIn;
    DOM.accountAppleLoginBtn.disabled = AUTH_STATE.signedIn;
    DOM.accountAppleLoginBtn.textContent = trKey(
      "account.sign_in_apple",
      "Sign in with Apple",
    );
  }

  if (DOM.accountSignOutBtn) {
    DOM.accountSignOutBtn.hidden = !AUTH_STATE.signedIn;
    DOM.accountSignOutBtn.disabled = !AUTH_STATE.signedIn;
    DOM.accountSignOutBtn.textContent = trKey("account.sign_out", "Sign out");
    DOM.accountSignOutBtn.setAttribute(
      "aria-label",
      trKey("account.sign_out", "Sign out"),
    );
  }

  if (DOM.accountSyncCheckBtn) {
    DOM.accountSyncCheckBtn.disabled = !AUTH_STATE.signedIn;
    DOM.accountSyncCheckBtn.textContent = trKey(
      "account.sync_check",
      "Check sync",
    );
  }
  if (DOM.accountSyncSection) {
    DOM.accountSyncSection.hidden = !AUTH_STATE.signedIn;
  }
  if (DOM.accountSyncSectionTitle) {
    DOM.accountSyncSectionTitle.textContent = trKey(
      "account.sync_section_title",
      "Sync",
    );
  }
  if (DOM.accountSyncStatus && !AUTH_STATE.signedIn) {
    DOM.accountSyncStatus.textContent = "";
  }

  if (!AUTH_STATE.signedIn) {
    setFirstSyncPanelVisible(false);
  }
}
