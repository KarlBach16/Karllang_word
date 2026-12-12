// Study-language filter contract over the real word data (audit 2026-09-23: A04).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ROOT, createMemoryStorage } = require("./helpers/app-context.cjs");

const DATA_DIR = path.join(ROOT, "www/data");
const STUDY_LANGS = ["de", "es", "en", "fr", "it", "pt", "pl", "nl", "ru", "sv", "ko", "ja", "zh"];

function listDataFiles() {
  return STUDY_LANGS.flatMap((lang) =>
    fs
      .readdirSync(path.join(DATA_DIR, lang))
      .filter((file) => file.endsWith(".js"))
      .sort()
      .map((file) => ({ lang, file: path.join("www/data", lang, file) })),
  );
}

// One context with every word file, the word source and the study helpers.
function createStudyContext() {
  const storage = createMemoryStorage();
  const classList = (on) => ({ contains: () => on });
  const DOM = {
    trainingModeSelect: { value: "cram" },
    trainingSourceMistakes: { classList: classList(false) },
    trainingSourceHard: { classList: classList(false) },
    trainingSourceBookmark: { classList: classList(true) },
    trainingCountSelect: { value: "10" },
    trainingSummary: { dataset: {}, style: {}, textContent: "" },
  };
  const calls = [];
  const context = vm.createContext({
    window: { localStorage: storage },
    localStorage: storage,
    console: { log() {}, info() {}, warn() {}, error() {} },
    DOM,
    t: () => ({}),
    trKey: (_key, fallback) => fallback,
    alert: () => calls.push("alert"),
    showView: (view) => calls.push(`showView:${view}`),
    showCramQuestion: () => calls.push("showCramQuestion"),
    hydrateSettingsToUI() {},
    applyTranslations() {},
    updateStudyStartSummary() {},
    logAnalyticsEvent() {},
    getTrainingAnalyticsParams: () => ({}),
  });
  const files = [
    ...listDataFiles().map((entry) => entry.file),
    "www/js/study/word-source.js",
    "www/js/core/storage.js",
    "www/js/app/settings.js",
    "www/script.js",
    "www/js/study/word-text.js",
    "www/js/study/srs.js",
    "www/js/study/word-stats.js",
    "www/js/features/training-start.js",
    "www/js/features/worddrop.js",
  ];
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), "utf8"), context, { filename: file });
  }
  // Cram session globals are declared in cram.js, which is not loaded here.
  vm.runInContext("TRAINING_CRAM_WORDS = []; TRAINING_CRAM_INDEX = 0; TRAINING_CRAM_REPEAT_INDEX = 0; TRAINING_CRAM_REPEAT_TOTAL = 3;", context);
  const run = (code) => vm.runInContext(code, context);
  return { context, run, storage, calls, DOM };
}

let shared;
function studyContext() {
  shared ||= createStudyContext();
  return shared;
}

function setStudyLang(app, lang) {
  app.run(`SETTINGS.studyLang = ${JSON.stringify(lang)}`);
}

test("every word of each of the 13 study languages passes its own filter", () => {
  const app = studyContext();
  for (const lang of STUDY_LANGS) {
    setStudyLang(app, lang);
    const result = app.run(`(() => {
      const words = getAllWords();
      return { total: words.length, passing: words.filter(belongsToCurrentStudyLang).length };
    })()`);
    assert.ok(result.total > 0, `${lang} has words`);
    assert.equal(result.passing, result.total, `${lang}: ${result.passing}/${result.total}`);
  }
});

test("words from another study language are rejected", () => {
  const app = studyContext();
  for (const lang of STUDY_LANGS) {
    setStudyLang(app, lang);
    const leaked = app.run(`(() => {
      const current = SETTINGS.studyLang;
      let leaked = 0;
      for (const other of ${JSON.stringify(STUDY_LANGS)}) {
        if (other === current) continue;
        SETTINGS.studyLang = other;
        const foreign = getAllWords().slice(0, 50);
        SETTINGS.studyLang = current;
        leaked += foreign.filter(belongsToCurrentStudyLang).length;
      }
      return leaked;
    })()`);
    assert.equal(leaked, 0, `${lang} accepted foreign words`);
  }
  setStudyLang(app, "pl");
  assert.equal(app.run("belongsToCurrentStudyLang({ id: 'x', lang: 'pl', lemma: '' })"), false);
  assert.equal(app.run("belongsToCurrentStudyLang(null)"), false);
});

test("data contract: every word carries its language and a lemma (no legacy schema)", () => {
  for (const { lang, file } of listDataFiles()) {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    const symbol = source.match(/const\s+(WORDS_\w+)\s*=/)[1];
    const words = vm.runInNewContext(`${source};${symbol}`, {}, { timeout: 10000 });
    const broken = words.filter((word) => word.lang !== lang || !String(word.lemma || "").trim());
    assert.equal(broken.length, 0, `${file}: ${broken.slice(0, 3).map((w) => w.id)}`);
  }
});

test("a single Polish bookmark starts Cram", () => {
  const app = studyContext();
  setStudyLang(app, "pl");
  const word = app.run("getAllWords()[0]");
  app.storage.clear();
  app.run(`setWordStatsById(${JSON.stringify(String(word.id))}, (s) => ({ ...s, bookmarked: true }))`);
  app.calls.length = 0;

  app.run('SETTINGS.mode = "typing"; handleTrainingStart()');
  assert.equal(app.run("SETTINGS.mode"), "typing");

  assert.equal(app.run("JSON.stringify(TRAINING_CRAM_WORDS.map((w) => w.id))"), JSON.stringify([word.id]));
  assert.ok(app.calls.includes("showCramQuestion"));
  assert.equal(app.run("TRAINING_MODE_KIND"), "cram");
});

test("Polish Word Drop has a non-empty normal pool", () => {
  const app = studyContext();
  setStudyLang(app, "pl");
  app.storage.clear();
  const pools = app.run(`(() => {
    const pools = buildWordDropPools();
    return Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, Array.isArray(v) ? v.length : v]));
  })()`);
  assert.ok(pools.allWords > 0 && pools.normalWords > 0, `pools: ${JSON.stringify(pools)}`);
});

test("Cram uses independent timestamps and includes recent errors at high levels", () => {
  const app = studyContext();
  setStudyLang(app, "de");
  app.storage.clear();
  app.DOM.trainingSourceMistakes.classList.contains = () => true;
  app.DOM.trainingSourceBookmark.classList.contains = () => false;
  app.run(`
    const [old, recent] = getAllWords();
    setWordStatsById(old.id, () => ({wrongAttempts:2,hardCount:1,
      lastWrongAt:Date.now()-35*86400000,lastHardAt:Date.now()}));
    setWordStatsById(recent.id, () => ({wrongAttempts:1,lastWrongAt:Date.now()}));
    saveWordState({id:recent.id,level:5,isNew:false});
    handleTrainingStart();
  `);
  assert.equal(app.run("TRAINING_CRAM_WORDS.length"), 1);
  assert.equal(app.run("TRAINING_CRAM_WORDS[0].id === recent.id"), true);
});

test("Word Drop source switches change bonus pools and leave a normal pool", () => {
  const app = studyContext();
  setStudyLang(app, "fr");
  app.storage.clear();
  app.run(`setWordStatsById(getAllWords()[0].id, () => ({hardCount:1,bookmarked:true}))`);
  app.DOM.trainingSourceMistakes.classList.contains = () => false;
  app.DOM.trainingSourceHard.classList.contains = () => true;
  app.DOM.trainingSourceBookmark.classList.contains = () => false;
  const hardOnly = app.run("buildWordDropPools()");
  assert.equal(hardOnly.mistakeWords.length, 1);
  assert.equal(hardOnly.bookmarkedWords.length, 0);
  app.DOM.trainingSourceHard.classList.contains = () => false;
  app.DOM.trainingSourceBookmark.classList.contains = () => true;
  const bookmarked = app.run("buildWordDropPools()");
  assert.equal(bookmarked.mistakeWords.length, 0);
  assert.equal(bookmarked.bookmarkedWords.length, 1);
  assert.ok(bookmarked.normalWords.length);
});
