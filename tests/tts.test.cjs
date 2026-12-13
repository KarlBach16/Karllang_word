const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createAppContext, ROOT } = require("./helpers/app-context.cjs");

const source = file => fs.readFileSync(path.join(ROOT, file), "utf8");

test("iOS registers the speech bridge used by the study and wordbook buttons", async () => {
  const controller = source("ios/App/App/MainViewController.swift");
  const plugin = source("ios/App/App/NativeTTSPlugin.swift");
  assert.match(controller, /registerPluginInstance\(NativeTTSPlugin\(\)\)/);
  const name = plugin.match(/let jsName = "([^"]+)"/)[1];
  const calls = [];
  const bridge = {
    isAvailable: async ({ lang }) => ({ available: lang === "de-DE" }),
    speak: async ({ lang, text }) => calls.push([lang, text]),
    stop: async () => {},
  };
  for (const method of Object.keys(bridge)) assert.ok(plugin.includes('CAPPluginMethod(name: "' + method + '"'));
  const {run, context} = createAppContext();
  context.window.Capacitor = { getPlatform: () => "ios", Plugins: { [name]: bridge } };
  run(source("www/js/features/tts.js"));
  run('SETTINGS.studyLang = "de"; SETTINGS.soundEnabled = true');
  assert.equal(run("hasNativeTtsSupport()"), true);
  run('speakStudyText("Hallo")');
  await new Promise(resolve => setImmediate(resolve));
  run('speakStudyText("Hallo")');
  await new Promise(resolve => setImmediate(resolve));
  run('SETTINGS.soundEnabled = false; speakStudyText("Hallo")');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [["de-DE", "Hallo"], ["de-DE", "Hallo"]]);
});
