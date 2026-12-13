const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createAppContext, ROOT } = require("./helpers/app-context.cjs");

function courseApp() {
  const app = createAppContext();
  for (const script of ["data/de/words_de_a1", "js/study/word-text", "js/study/answer-flow",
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
  for (const key of ["COURSE_DE_A1","WORD_STATS","STATS","DAILY_SUMMARY","ATTENDANCE"]) {
    const before = storage.snapshot();
    const target = run("STORAGE_KEYS." + key);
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
  run('safeSet(STORAGE_KEYS.COURSE_DE_A1, "[{}]")');
  assert.throws(()=>run("readCourseRun()"));
  assert.equal(run("safeGet(STORAGE_KEYS.COURSE_DE_A1)"),"[{}]");
  assert.equal(run('profileIndex.active="a"; readCourseRun().history.length'),1);
});
