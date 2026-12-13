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
  assert.equal(run("coursePanels(run,true,false,false).cards[1].rows[1][1]"), "9개");
  assert.equal(run("coursePanels(run,false,true,false).cards[1].rows.length"), 1);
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
