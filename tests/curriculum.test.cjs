const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT } = require("./helpers/app-context.cjs");

const ctx = vm.createContext({ structuredClone });
for (const file of ["www/data/de/words_de_a1.js", "www/js/study/word-text.js",
  "www/js/course/de-a1.js", "www/js/course/engine.js", "pilot/report.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), "utf8"), ctx, { filename: file });
}
const { compileCourse, courseDay, courseStats, courseStep, courseMemory, planCourseDay, answerCourseStep } = ctx;
const { course, words } = vm.runInContext(`
  const SETTINGS = { studyLang: "de" };
  ({course:compileCourse(DE_A1_PILOT, WORDS_DE_A1, buildStudyForm),words:WORDS_DE_A1})`, ctx);
const { lessons, cards } = course;
const start = courseDay(new Date(2026, 11, 13));

test("100 pilot IDs and 594 deferred IDs cover the vocabulary exactly once", () => {
  const remaining = Object.values(require("../pilot/de-a1/backlog.json")).flat();
  assert.equal(cards.size, 100);
  assert.equal(remaining.length, 594);
  const ids = [...cards.keys(), ...remaining];
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.sort(), Array.from(words, w => w.id).sort());
});

test("every lesson has a mixed vocabulary, reusable phrases and a valid contextual check", () => {
  assert.equal(lessons.length, 10);
  assert.equal(course.course.units.length, 5);
  const cues = new Set();
  for (const [idx, lesson] of lessons.entries()) {
    assert.equal(lesson.items.length, 10);
    if (idx) assert.ok(lesson.reuseIds.length > 0);
    const pos = new Set();
    assert.ok(lesson.goal && lesson.model.de && lesson.model.ko && lesson.check.ko);
    assert.equal(lesson.check.sentence.split("___").length, 2);
    for (const { wordId } of lesson.items) {
      const { word, cue, example, target } = cards.get(wordId);
      assert.ok(cue && example && target);
      assert.ok(!cues.has(cue + word.pos), cue);
      cues.add(cue + word.pos);
      pos.add(word.pos);
      if (word.pos === "Nomen") assert.match(target, /^(der|die|das) [A-ZÄÖÜ]/);
    }
    assert.ok(pos.has("Verb") && pos.has("Nomen") && pos.size >= 3, lesson.id);
  }
});

test("invalid references and duplicate introductions cannot silently reach the queue", () => {
  const source = structuredClone(course.course);
  const first = source.units[0].lessons[0];
  first.reuseIds = [first.items[0].wordId];
  assert.throws(() => compileCourse(source, words, ctx.buildStudyForm), /prerequisite/);
  first.reuseIds = [];
  first.items[1].wordId = first.items[0].wordId;
  assert.throws(() => compileCourse(source, words, ctx.buildStudyForm), /Invalid course word/);
});

function runDay(session, misses = new Set(), retryMisses = new Set()) {
  const trace = [];
  while (!session.finished) {
    const { kind, id } = courseStep(course, session);
    trace.push([id, kind]);
    assert.ok(trace.length < 200);
    const card = cards.get(id);
    const fail = (kind === "recall" && misses.has(id)) || (kind === "retry" && retryMisses.has(id));
    const answer = kind === "check" ? card.word.lemma : card.target;
    session = answerCourseStep(course, session, fail ? null : answer.normalize("NFD"));
  }
  return { session, trace };
}

test("unknown cards route through copy then delayed recall and only repeat failures get Cram", () => {
  const initial = planCourseDay(course, [], start);
  const [a, b, c] = initial.fresh;
  const copy = answerCourseStep(course, initial, null);
  assert.equal(answerCourseStep(course, copy, "oops"), copy);
  assert.equal(courseStep(course, copy).kind, "copy");
  const { session, trace } = runDay(initial, new Set([a,b]), new Set([b]));
  const pathFor = id => trace.filter(t => t[0] === id).map(t => t[1]);
  assert.deepEqual(pathFor(a), ["recall","copy","retry"]);
  assert.deepEqual(pathFor(b), ["recall","copy","retry","cram","cramAgain"]);
  assert.deepEqual(pathFor(c), ["recall"]);
  assert.ok(trace.findIndex(t => t[1] === "retry") > 9);
  assert.equal(courseStats(course,[session],start).learning,2);
  assert.equal(courseStats(course,[session],start).retained,0);
  assert.equal(session.checkCorrect,true);
  assert.equal(Object.keys(initial.attempts).length,0);
});

test("resume, midnight, duplicate dates and an unaided miss do not inflate memory", () => {
  const first = planCourseDay(course, [], start);
  const id = first.fresh[0];
  const partial = answerCourseStep(course, first, cards.get(id).target);
  assert.equal(planCourseDay(course,[partial],start),partial);
  const next = planCourseDay(course,[partial],start+1);
  assert.ok(next.review.includes(id) && !next.fresh.includes(id));
  assert.equal(next.fresh.length,9);
  const day1 = runDay(first).session;
  const day2 = runDay(planCourseDay(course,[day1],start+1)).session;
  assert.equal(courseMemory([day1,day1]).get(id).streak,1);
  assert.equal(courseStats(course,[day1,day2],start+1).retained,10);
  const day4 = runDay(planCourseDay(course,[day1,day2],start+3),new Set([id])).session;
  assert.equal(courseMemory([day1,day2,day4]).get(id).streak,0);
  assert.equal(courseMemory([day1,day2,day4]).get(id).due,start+4);
});

test("14 complete study days include 4 review days and measure genuine first attempts", () => {
  for (const misses of [new Set(),new Set(cards.keys())]) {
    const history = [];
    for (let i=0;i<14;i++) {
      const day = planCourseDay(course,history,start+i);
      assert.equal(day.fresh.length,[4,8,12,14].includes(i+1) ? 0 : 10);
      assert.ok(day.review.length <= 20);
      assert.equal(new Set([...day.fresh,...day.review]).size,day.fresh.length+day.review.length);
      history.push(runDay(day,misses).session);
      const stats = courseStats(course,history,start+i);
      assert.equal(stats.unseen+stats.learning+stats.recalled+stats.retained,100);
      if (i < 7) assert.equal(stats.change,null);
    }
    const final = courseStats(course,history,start+13);
    assert.equal(final.unseen,0);
    assert.equal(final.retained,misses.size ? 0 : 100);
    assert.equal(final.change,final.retained-courseStats(course,history,start+6).retained);
  }
});

test("pilot report uses first tries, distinguishes next-day reviews and counts partial days", () => {
  const first = planCourseDay(course, [], start);
  const [a, b] = first.fresh;
  const day1 = runDay(first, new Set([a, b]), new Set([b])).session;
  const day2 = runDay(planCourseDay(course, [day1], start + 1), new Set([b])).session;
  const day3 = planCourseDay(course, [day1, day2], start + 2);
  const partial = answerCourseStep(course, day3, null);
  const history = [day1, day2, partial];
  const original = JSON.stringify(history);
  const report = ctx.pilotReport(course, history);
  assert.equal(report.days[0].firstTry.correct, 8);
  assert.equal(report.days[0].nextDay.total, 0);
  assert.equal(report.days[1].retained, 8);
  assert.equal(report.nextDay.total, 10);
  assert.equal(report.nextDay.correct, 9);
  assert.equal(report.days[2].firstTry.total, 1);
  assert.equal(report.days[2].finished, false);
  assert.equal(report.firstTry.total, 31);
  assert.equal(report.firstTry.correct, 27);
  assert.equal(JSON.stringify(history), original);

  const late = runDay(planCourseDay(course, [day1], start + 2)).session;
  const skipped = ctx.pilotReport(course, [day1, late]);
  assert.equal(skipped.nextDay.total, 0);
  assert.equal(skipped.days[1].review.total, 10);
  assert.equal(skipped.days[1].number, 2);
});

test("first 14 study days exclude later reviews and export only permitted responses and totals", () => {
  const history = [];
  for (let i = 0; i < 17; i++) {
    const session = planCourseDay(course, history, start + i);
    if (session) history.push(runDay(session).session);
  }
  assert.ok(history.length > 14);
  const report = ctx.pilotReport(course, history, (_, name) =>
    ({ start: "쉬웠어요", load: "적당했어요", continue: "네" }[name] || "private text"));
  assert.equal(report.days.length, 14);
  assert.deepEqual(Array.from(report.days.filter(d => Object.keys(d.responses).length), d => d.number), [1,4,8,12,14]);
  assert.equal(report.days.at(-1).responses.continue, "네");
  assert.equal(report.days.at(-1).retained, courseStats(course, history.slice(0, 14), start + 13).retained);
  assert.doesNotMatch(JSON.stringify(report), /private text|attempts|wordId|Hallo/);
});
