const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createAppContext, ROOT } = require("./helpers/app-context.cjs");

function courseApp() {
  const app = createAppContext();
  for (const script of ["data/de/words_de_a1", "data/de/words_de_a2", "data/fr/words_fr_a1",
    "js/app/i18n", "js/app/ui-labels", "js/features/cefr-progress", "js/study/word-source", "js/study/word-text", "js/study/answer-flow",
    "js/course/de-a1", "js/course/engine", "js/course/session", "js/course/panels"]) {
    app.run(fs.readFileSync(path.join(ROOT, "www", script + ".js"), "utf8"));
  }
  app.run(`
    loadSettings();
    SETTINGS.uiLang = "ko"; SETTINGS.studyLang = "de"; SETTINGS.mode = "copy";
    APP_STATE.sessionMode = "typing";
    function getSessionReportWordLabel(w) { return w.lemma; }
    let run = readCourseRun();
    const id = run.session.fresh[0], word = run.course.cards.get(id).word;
    function submit(correct) {
      const step = courseStep(run.course, run.session);
      const card = run.course.cards.get(step.id);
      const input = step.kind === "check" ? card.word.lemma : card.target;
      const next = answerCourseStep(run.course, run.session, correct ? input : null);
      return saveCourseStep(run, step, next);
    }
  `);
  return app;
}

test("course answer actions use the current word without advancing or changing free study mode", () => {
  const {run, DOM} = courseApp();
  run(fs.readFileSync(path.join(ROOT, "www/js/core/utils.js"), "utf8"));
  const buttons = {};
  DOM.questionDisplay = {
    insertAdjacentHTML(_, html) {
      for (const [, id] of html.matchAll(/id="([^"]+)"/g)) {
        buttons[id] = { addEventListener(type, listener) { this[type] = listener; } };
      }
    },
  };
  DOM.mainCard = { classList: { add() {} } };
  DOM.answerInput = { blur() {} };
  DOM.skipBtn = { style: {} };
  DOM.feedback = {};
  DOM.mainBtn = {};
  run(`
    let spoken, detail;
    function speakStudyText(text) { spoken = text; }
    function openWordDetail(word) { detail = word; }
    function updateTtsUiState() {}
    function setPhase(phase) { APP_STATE.phase = phase; }
    SETTINGS.mode = "card";
    APP_STATE.courseRun = run;
    APP_STATE.phase = "QUESTION";
  `);
  run("document").getElementById = id => id === "cardLevelBadge" ? {} : buttons[id];
  run('confirmCourseStep("Hallo")');
  assert.match(DOM.questionDisplay.innerHTML, /answer-main">Hallo</);
  const saved = run("run.raw");
  buttons.speakerBtn.click();
  buttons.detailBtn.click();
  buttons.bookmarkToggle.click();
  assert.equal(run("spoken"), "Hallo");
  assert.equal(run("detail === word"), true);
  assert.equal(run("getWordStatsById(id).bookmarked"), true);
  buttons.bookmarkToggle.click();
  assert.equal(run("getWordStatsById(id).bookmarked"), false);
  assert.equal(run("readCourseRun().raw"), saved);
  assert.equal(run("APP_STATE.phase"), "ANSWER");
  assert.equal(run("SETTINGS.mode"), "card");
});

test("course first attempts share SRS, daily counts and mistakes without grading remedial actions", () => {
  const {run} = courseApp();
  assert.equal(run("submit(false)"), true);
  assert.equal(run("courseStep(run.course, readCourseRun().session).kind"), "copy");
  run("run = readCourseRun(); submit(true); for (let i=0; i<9; i++) submit(true); submit(false); submit(true); submit(true); submit(true)");
  assert.equal(run("run.session.finished"), true);
  assert.equal(run("getDailySummary().total"), 10);
  assert.equal(run("getDailySummary().correct"), 9);
  assert.equal(run("getStats().newLearned"), 10);
  assert.equal(run("getWordStatsById(id).wrongAttempts"), 1);
  assert.equal(run("getWordStatsById(id).totalViews"), 1);
  assert.equal(run("getWordState(word).nextDue"),run("nowDay()+1"));
  assert.equal(run("getAttendanceDates().length"), 1);
  assert.equal(run("SETTINGS.mode"), "copy");
  assert.equal(run("coursePanels(run,true,false,false).cards[0].rows[1][1]"), "9개");
  assert.equal(run("coursePanels(run,false,true,false).cards[1].rows.length"), 1);
});

test("reopening a lesson keeps assisted words out of first-try scores and next-day retention", () => {
  const {run, storage} = courseApp();
  // Reveal Hallo, copy it, answer nine words, retry Hallo and finish the sentence.
  run("submit(false); for (let i = 0; i < 12; i++) submit(true)");
  const saved = storage.snapshot();
  const result = run("coursePanels(readCourseRun(), false, true, false).cards");
  assert.equal(result[0].rows[0][1], "9 / 10개");
  assert.deepEqual(Array.from(result[1].rows, row => row[0]), ["Hallo"]);
  assert.match(result[2].detail, /^복습 10개/);
  const growth = () => Object.fromEntries(run("coursePanels(readCourseRun(), true, false, false).cards[0].rows"));
  assert.deepEqual(growth(), {
    "기억 정착": "0개", "회상 가능": "9개", "학습 중": "1개", "미학습": "90개",
    "최근 7일 첫 시도 정답률": "90%",
  });
  assert.deepEqual(storage.snapshot(), saved);

  run("const tomorrow = run.today + 1; nowDay = () => tomorrow; run = readCourseRun()");
  assert.equal(run("run.session.review.length"), 10);
  assert.equal(run("run.session.review[0]"), run("id"));
  run("for (let i = 0; i < 10; i++) submit(true)");
  assert.equal(growth()["기억 정착"], "9개");
  assert.equal(growth()["회상 가능"], "1개");
});

test("only Study offers course actions before, during and after a lesson", () => {
  const {run} = courseApp();
  function check(button) {
    const home = run("coursePanels(readCourseRun(), true, false, false)");
    assert.equal(home.tabs.length, 0);
    assert.equal(home.cards.length, 1);
    assert.equal(home.cards[0].title, "나의 어휘 성장");
    assert.equal(home.cards[0].action, undefined);
    assert.equal(home.cards[0].button, undefined);
    const study = run("coursePanels(readCourseRun(), false, false, false)");
    assert.equal(study.cards[0].button, button);
    assert.equal(study.cards[0].action, "course_start");
  }
  check("오늘의 학습 시작하기");
  run("submit(true)");
  check("이어서 학습하기");
  run("for (let i = 0; i < 10; i++) submit(true)");
  check("오늘의 결과 보기");
});

test("free study settings and an already reviewed word survive a same-day course success", () => {
  const {run} = courseApp();
  run('saveWordState({id,level:4,lastReviewed:nowDay(),nextDue:nowDay()+7,isNew:false}); submit(true)');
  assert.equal(run("getWordState(word).level"), 4);
  assert.equal(run("getWordState(word).nextDue"), run("nowDay()+7"));
  assert.equal(run("getStats().newLearned"), 0);
  assert.equal(run("getDailySummary().reviewCount"), 1);
  assert.equal(run("coursePanels(run,false,false,true).cards.length"), 0);
  assert.equal(run('SETTINGS.studyLang="fr"; readCourseRun()'), null);
  assert.equal(run('SETTINGS.studyLang="de"; SETTINGS.uiLang="en"; readCourseRun()'), null);
});

test("course and regular progress roll back together and retry only once", () => {
  const {run,storage} = courseApp();
  for (const key of ["run.key","STORAGE_KEYS.WORD_STATS","STORAGE_KEYS.STATS","STORAGE_KEYS.DAILY_SUMMARY","STORAGE_KEYS.ATTENDANCE"]) {
    const before = storage.snapshot();
    const target = run(key);
    storage.failWrite = k => k === target;
    assert.equal(run("submit(true)"),false);
    assert.deepEqual(storage.snapshot(),before);
    assert.equal(run("hasPendingSyncRecovery()"),false);
    assert.equal(run("courseStep(run.course,run.session).id"),run("id"));
  }
  storage.failWrite = null;
  assert.equal(run("submit(true)"),true);
  assert.equal(run("getStats().totalReviewed"),1);
});

test("profile changes, stale tabs and damaged records do not overwrite a course", () => {
  const {run} = courseApp();
  run('const old = readCourseRun(); submit(true); run = old');
  assert.equal(run("submit(false)"),false);
  run('run=readCourseRun(); profileIndex={primary:"a",active:"b"}');
  assert.equal(run("submit(true)"),false);
  assert.equal(run("readCourseRun().history.length"),0);
  run('safeSet(run.key, "[{}]")');
  assert.throws(()=>run("readCourseRun()"));
  assert.equal(run("safeGet(run.key)"),"[{}]");
  assert.equal(run('profileIndex.active="a"; readCourseRun().history.length'),1);
});

function registerTestCourses(run) {
  run(`
    function fixture(word) {
      const wordId = word.id;
      return { studyLang: word.lang, level: word.cefr, uiLang: "ko", reviewDays: [],
        units: [{ id: "unit", lessons: [{ id: "lesson", title: "연습", reuseIds: [],
          items: [{ wordId, example: word.lemma }], check: { wordId } }] }] };
    }
    COURSE_CATALOG.push(fixture(WORDS_DE_A2[0]), fixture(WORDS_FR_A1[0]));
    function pick(level) {
      APP_STATE.coursePanels = coursePanels(readCourseRun(), false, false, false);
      courseAction("course_level", level);
    }
    function homeCards() { return coursePanels(readCourseRun(), true, false, false).cards; }
  `);
}

test("unpublished course levels cannot be selected or change free study", () => {
  const {run, storage} = courseApp();
  const before = storage.snapshot();
  const card = run("APP_STATE.coursePanels = coursePanels(run,false,false,false); APP_STATE.coursePanels.cards[0]");
  assert.equal(card.levelPicker.value, "A1");
  assert.deepEqual(Array.from(card.levelPicker.options, o => o.disabled), [false, true, true, true]);
  assert.equal(run("run.key"), "karllang_course_de_a1_v1");
  run('courseAction("course_level","A2"); courseAction("course_level","unexpected")');
  assert.deepEqual(storage.snapshot(), before);
  assert.equal(run('coursePanels(run,false,false,true).cards.length'), 0);
});

test("home and study follow the selected course without mixing levels, languages or profiles", () => {
  const {run} = courseApp();
  registerTestCourses(run);
  run('submit(false); pick("A2")');
  assert.equal(run("submit(true)"), false); // Old A1 tab.
  assert.equal(run("SETTINGS.newWordCefr"), "A1");
  assert.equal(run("run = readCourseRun(); run.history.length"), 0);
  assert.equal(run("submit(true)"), true);
  assert.equal(run("homeCards()[0].caption"), "독일어 A2 과정 · 1 / 1개");
  assert.deepEqual(Array.from(run("homeCards()[1].rows"), row => [...row]), [["A1","1 / 100개"],["A2","1 / 1개"]]);
  assert.equal(run('SETTINGS.studyLang = "fr"; homeCards()[0].caption'), "프랑스어 A1 과정 · 0 / 1개");
  assert.equal(run('run = readCourseRun(); submit(true)'), true);
  assert.equal(run('SETTINGS.studyLang = "de"; selectedCourse().level'), "A2");
  assert.equal(run('profileIndex = {primary:"a",active:"b"}; selectedCourse().level'), "A1");
  assert.equal(run('readCourseRun().history.length'), 0);
  assert.equal(run('profileIndex.active="a"; selectedCourse().level'), "A2");
  run('pick("A1"); run = readCourseRun()');
  assert.equal(run("courseStep(run.course,run.session).kind"), "copy");
  assert.equal(run("homeCards()[0].caption"), "독일어 A1 과정 · 1 / 100개");
});

test("a failed write in a second course rolls back without touching the first course", () => {
  const {run,storage} = courseApp();
  registerTestCourses(run);
  run('submit(true); pick("A2"); run = readCourseRun()');
  const before = storage.snapshot();
  const stats = run("STORAGE_KEYS.STATS");
  storage.failWrite = k => k === stats;
  assert.equal(run("submit(true)"), false);
  assert.deepEqual(storage.snapshot(), before);
  assert.equal(run("hasPendingSyncRecovery()"), false);
  storage.failWrite = null;
  run('safeSet(run.key, "[{}]"); safeSet(STORAGE_KEYS.COURSE_LEVEL + "de", "A1")');
  assert.equal(run("homeCards()[1].rows[1][1]"), "기록 확인 필요");
  assert.equal(run("homeCards()[0].caption"), "독일어 A1 과정 · 1 / 100개");
});
