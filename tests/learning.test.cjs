const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, createAppContext } = require("./helpers/app-context.cjs");

function learningApp() {
  const app = createAppContext();
  for (const script of [
    "features/study-ready", "features/typing-hint", "features/share-card",
    "study/word-text", "study/display", "study/pos-labels", "study/word-set-cache",
    "study/queue", "study/question-render", "study/answer-flow",
  ]) {
    app.run(fs.readFileSync(path.join(ROOT, "www/js", script + ".js"), "utf8"));
  }
  app.run(`
    loadSettings();
    CURRENT_LANG = "ko";
    const WRONG_PRACTICE_ACTIVE = false;
    function t() { return {}; }
    function updateProgressBar() {}
    function renderWordbookIfNeeded() {}
    function getSessionReportWordLabel(w) { return w.lemma; }
    function setPhase(phase) { APP_STATE.phase = phase; }
    function showEndStats() { setPhase("FINISHED"); }
    const words = ["anfangen", "beginnen", "aufhören"].map((lemma,i) => ({
      id: String(i), lemma, pos: "Verb", cefr: "A1", meanings: {ko:i === 2 ? "멈추다" : "시작하다"}
    }));
    function getAllWords() { return words; }
    function answer(mode = "typing", correct = true) {
      SETTINGS.mode = mode;
      resetSessionReport();
      const word = words[0];
      const state = getWordState(word);
      const card = {word, state, isNew:state.isNew, _sessionAnswerCorrect:correct};
      Object.assign(APP_STATE, {phase:"ANSWER", currentCard:card, queue:[card, {word:words[1]}], completed:0});
    }
  `);
  return app;
}

for (const key of [
  "karllang_sync_apply_journal_v1", "karllang_word_de_0", "karllang_stats_v4",
  "karllang_word_stats_v4", "karllang_daily_summary_v1", "karllang_attendance_v1",
]) {
  test("rating rollback, retry and double tap at " + key, () => {
    const { run, storage } = learningApp();
    run('incrementTotalViews("0"); answer("typing", false)');
    const original = storage.snapshot();
    storage.failWrite = k => k === key;
    run('handleRating("hard")');
    assert.deepEqual(storage.snapshot(), original);
    assert.equal(run("APP_STATE.completed"), 0);
    assert.equal(run("APP_STATE.currentCard === APP_STATE.queue[0]"), true);
    storage.failWrite = null;
    run('handleRating("hard"); handleRating("hard")');
    assert.equal(run("APP_STATE.completed"), 1);
    assert.equal(run("APP_STATE.queue[0].word.id"), "1");
    assert.equal(run("getStats().totalReviewed"), 1);
    assert.equal(run("getDailySummary().wrong"), 1);
    assert.equal(run("getDailySummary().total"), 1);
    assert.equal(run("getAttendanceDates().length"), 1);
    assert.equal(run('getWordStatsById("0").wrongAttempts'), 1);
    assert.equal(run('getWordStatsById("0").hardCount'), 1);
  });
}

test("a study journal surviving a crash restores only touched keys at startup", () => {
  const { run, storage } = learningApp();
  run(`saveStats({totalReviewed:4});
    const previous = [[STORAGE_KEYS.STATS, safeGet(STORAGE_KEYS.STATS)], [getSrsKey("0"), null]];
    safeSet(SYNC_APPLY_JOURNAL_KEY, JSON.stringify({kind:"study", previous}));
    rawSet(STORAGE_KEYS.STATS, "{}"); rawSet(getSrsKey("0"), "{}")`);
  const restarted = createAppContext({ storage });
  restarted.run("loadSettings()");
  assert.equal(restarted.run("getStats().totalReviewed"), 4);
  assert.equal(restarted.run('safeGet(getSrsKey("0"))'), null);
  assert.equal(restarted.run("hasPendingSyncRecovery()"), false);
});

test("same-day practice preserves due date and cannot inflate level or accuracy", () => {
  const { run } = learningApp();
  run('for (const mode of ["card","copy","typing"]) {answer(mode); handleRating("easy")}');
  assert.equal(run("getStats().newLearned"), 1);
  assert.equal(run("getWordState(words[0]).level"), 1);
  assert.equal(run("getWordState(words[0]).nextDue - nowDay()"), 1);
  assert.equal(run("getShareCardData().accuracy"), "100%");
  assert.equal(run("getShareCardData({total:3, correct:0, wrong:0}).accuracy"), "—");
  assert.equal(run("getShareCardData({total:8, correct:2, wrong:1}).accuracy"), "67%");
});

test("wrong answers restrict rating and bring a level 5 word back tomorrow", () => {
  const { run } = learningApp();
  run(`saveWordState({id:"0",level:5,isNew:false,lastReviewed:nowDay()-15,nextDue:nowDay()});
    answer("typing", false); handleRating("easy"); handleRating("normal")`);
  assert.equal(run("APP_STATE.completed"), 0);
  run('handleRating("hard")');
  assert.equal(run("getWordState(words[0]).level"), 1);
  assert.equal(run("getWordState(words[0]).nextDue - nowDay()"), 1);
});

test("free study keeps the localized Start prompt with or without today's set", () => {
  const {run, DOM} = learningApp();
  run(fs.readFileSync(path.join(ROOT, "www/translations.js"), "utf8"));
  DOM.questionDisplay = { textContent: "" };
  run('APP_STATE.phase = "READY"; DOM.questionDisplay.textContent = TRANSLATIONS.ko.start_prompt; updateStudyStartSummary()');
  assert.equal(DOM.questionDisplay.textContent, "시작 버튼을 누르세요");
  run('saveStudyWordSet(["0"], {day:getLocalDateKey(), filterKey:studySetFilterKey()}); updateStudyStartSummary()');
  assert.equal(DOM.questionDisplay.textContent, "시작 버튼을 누르세요");
});

test("local midnight expires the set, prioritizes overdue words and assigns attendance per rating", () => {
  const { run, context } = learningApp();
  let instant = +new Date(2026, 11, 11, 23, 59);
  context.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  };
  run(`SETTINGS.goalTyping = 1;
    saveStudyWordSet(["0"], {day:getLocalDateKey(), filterKey:studySetFilterKey()});
    saveWordState({id:"2",level:3,isNew:false,lastReviewed:nowDay()-10,nextDue:nowDay()-6});
    buildQueue()`);
  assert.equal(run("APP_STATE.queue[0].word.id"), "0");
  assert.equal(run("getAttendanceDates().length"), 0);
  run('answer("card");handleRating("normal"); cancelQuestionTransition()');
  instant += 120000;
  run("buildQueue()");
  assert.equal(run("APP_STATE.queue[0].word.id"), "2");
  assert.equal(run("getDailySummary().total"), 0);
  run('answer();handleRating("normal")');
  assert.equal(run("getWordState(words[0]).level"), 2);
  assert.equal(run("getDailySummary().total"), 1);
  assert.equal(run("getLearningStreakDays()"), 2);
});

test("typing separates duplicate prompts, guards identical languages and normalizes NFC", () => {
  const { run } = learningApp();
  run('SETTINGS.mode = "typing"');
  assert.notEqual(run("getTypingPromptClue(words[0])"), run("getTypingPromptClue(words[1])"));
  assert.equal(run('evaluateTypingAnswer("aufhören".normalize("NFD"),{word:words[2]})'), "correct");
  assert.equal(run('CURRENT_LANG = "de"; needsDifferentTypingLanguage()'), true);
});

test("leaving a pending transition cannot complete an empty session", () => {
  const { run, timers } = learningApp();
  run('answer(); handleRating("normal"); cancelQuestionTransition(); APP_STATE.queue=[]; setPhase("READY")');
  timers.advance(500);
  assert.equal(run("APP_STATE.phase"), "READY");
});

test("home uses the same distinct practiced words for the CEFR count and bar", () => {
  const { run, DOM } = learningApp();
  run(fs.readFileSync(path.join(ROOT, "www/js/features/cefr-progress.js"), "utf8"));
  DOM.cefrBars = { A1: {style:{}} };
  DOM.cefrCounts = { A1: {} };
  run(`
    function belongsToCurrentStudyLang() { return true; }
    answer("card"); handleRating("easy");
    answer("card"); handleRating("easy");
    saveWordState({id:"1",level:2,isNew:false});
    updateCefrProgress();
  `);
  assert.equal(DOM.cefrCounts.A1.textContent, "2/3");
  assert.ok(Math.abs(parseFloat(DOM.cefrBars.A1.style.width) - 200 / 3) < 0.001);
});

test("a damaged recovery journal or backup keeps originals protected", () => {
  const { run } = learningApp();
  run(`
    saveStats({totalReviewed:11});
    const key = backupCurrentLocalSyncData();
    const corrupt = JSON.parse(safeGet(key));
    corrupt.data[STORAGE_KEYS.STATS] = "{}";
    rawSet(key, JSON.stringify(corrupt));
    rawSet(SYNC_APPLY_JOURNAL_KEY, JSON.stringify({backupKey:key}));
  `);
  assert.equal(run("recoverInterruptedSyncApply()"), "recovery_failed");
  assert.equal(run("getStats().totalReviewed"), 11);
  run('rawSet(SYNC_APPLY_JOURNAL_KEY, JSON.stringify({kind:"study",checksum:"bad"}))');
  assert.equal(run("recoverInterruptedSyncApply()"), "recovery_failed");
  assert.equal(run("safeSet(STORAGE_KEYS.STATS, '{}')"), false);
});
