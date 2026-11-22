const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createAppContext, ROOT } = require("./helpers/app-context.cjs");

test("HTML loads the pinned npm browser bundle from the app", () => {
  const html = fs.readFileSync(path.join(ROOT, "www/index.html"), "utf8");
  assert.match(html, /src="vendor\/supabase\/supabase.js"/);
  assert.deepEqual(fs.readFileSync(path.join(ROOT, "www/vendor/supabase/supabase.js")),
    fs.readFileSync(require.resolve("@supabase/supabase-js/dist/umd/supabase.js")));
});

test("offline guest keeps local study and gets retry guidance for account actions", async () => {
  const app = createAppContext();
  app.context.navigator.onLine = false;
  let message;
  app.context.window.alert = text => { message = text; };
  app.run("loadSettings(); saveStats({totalReviewed:1}); renderAuthState()");
  assert.equal(app.run("getStats().totalReviewed"), 1);
  assert.match(app.DOM.accountStatusDetail.textContent, /Offline/);
  await app.run("signInWithGoogle()");
  assert.match(message, /Reconnect/);
  await app.run("runManualRemoteSyncCheck()");
  assert.match(app.DOM.accountSyncStatus.textContent, /Reconnect/);
});
