// Pure course rules. No app storage, SRS writes or network dependencies.
function courseDay(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

function compileCourse(course, vocabulary, formForWord) {
  const source = new Map(vocabulary.map(word => [word.id, word]));
  const cards = new Map();
  const lessons = [];
  const keys = new Set();
  function unique(key) {
    if (!key || keys.has(key)) throw Error("Invalid course ID " + key);
    keys.add(key);
  }
  for (const unit of course.units) {
    unique(unit.id);
    for (const lesson of unit.lessons) {
      unique(lesson.id);
      for (const id of lesson.reuseIds) {
        if (!cards.has(id)) throw Error("Unintroduced prerequisite " + id);
      }
      for (const item of lesson.items) {
        const word = source.get(item.wordId);
        if (!word || cards.has(word.id) || word.lang !== course.studyLang || word.cefr !== course.level) {
          throw Error("Invalid course word " + item.wordId);
        }
        const card = {
          word, lessonId: lesson.id, target: formForWord(word),
          cue: item.cue || word.meanings[course.uiLang],
          example: item.example || word.examples?.[0],
        };
        if (!card.target || !card.cue || !card.example) throw Error("Incomplete card " + word.id);
        cards.set(word.id, card);
      }
      if (cards.get(lesson.check.wordId)?.lessonId !== lesson.id) throw Error("Invalid check " + lesson.id);
      lessons.push({ ...lesson, unitId: unit.id });
    }
  }
  return { course, lessons, cards };
}

// Only the first unaided response on a distinct study date is evidence.
// A miss breaks the streak. Copies, immediate retries and cloze checks never promote.
function courseMemory(sessions, through = Infinity) {
  const memory = new Map();
  for (const session of sessions) {
    if (session.day > through) continue;
    for (const [id, attempt] of Object.entries(session.attempts)) {
      const last = memory.get(id);
      if (last && last.day >= session.day) continue;
      const streak = attempt.correct ? (last?.streak || 0) + 1 : 0;
      const interval = [1, 1, 2, 4, 7, 15][Math.min(streak, 5)];
      memory.set(id, { day: session.day, streak, due: session.day + interval });
    }
  }
  return memory;
}

function courseStats(course, sessions, today) {
  const memory = courseMemory(sessions, today);
  const counts = { unseen: 0, learning: 0, recalled: 0, retained: 0 };
  for (const id of course.cards.keys()) {
    const state = memory.get(id);
    if (!state) counts.unseen++;
    else if (!state.streak) counts.learning++;
    else if (state.streak === 1) counts.recalled++;
    else counts.retained++;
  }
  const previous = courseMemory(sessions, today - 7);
  const lastWeek = [...previous.values()].filter(state => state.streak >= 2).length;
  return { ...counts, change: sessions.length && sessions[0].day <= today - 7
    ? counts.retained - lastWeek : null };
}

function planCourseDay(course, sessions, today) {
  const last = sessions.at(-1);
  if (last && last.day >= today) return last;
  const memory = courseMemory(sessions);
  const due = [...memory].filter(([, state]) => state.due <= today)
    .sort(([, a], [, b]) => a.due - b.due || a.streak - b.streak);
  const review = due.slice(0, 20).map(([id]) => id);
  const upcoming = course.lessons.find(lesson => lesson.items.some(item => !memory.has(item.wordId)));
  // Count days of actual practice, not missed calendar days.
  const dayNumber = sessions.length + 1;
  const reviewDay = course.course.reviewDays.includes(dayNumber) && review.length;
  const lesson = reviewDay ? null : upcoming;
  const fresh = lesson ? lesson.items.map(item => item.wordId).filter(id => !memory.has(id)) : [];
  if (!review.length && !fresh.length) return null;
  return { day: today, lessonId: lesson?.id || null, review, fresh, attempts: {}, finished: false };
}

function courseStep(course, session) {
  if (session.finished) return { kind: "finished" };
  const ids = [...session.review, ...session.fresh];
  for (const id of ids) {
    const attempt = session.attempts[id];
    if (!attempt) return { kind: "recall", id };
    if (attempt.stage === "copy") return { kind: "copy", id };
  }
  // Place other prompts between seeing the answer and trying it again.
  for (const id of ids) {
    const attempt = session.attempts[id];
    if (attempt.stage !== "done") return { kind: attempt.stage, id };
  }
  if (session.lessonId) {
    const lesson = course.lessons.find(x => x.id === session.lessonId);
    return { kind: "check", id: lesson.check.wordId, lesson };
  }
  return { kind: "finished" };
}

function matchesCourseAnswer(actual, expected) {
  const clean = text => text.normalize("NFC").trim().replace(/\s+/g, " ");
  return clean(actual) === clean(expected);
}

// Produce a new snapshot. Callers persist it before advancing the interface.
function answerCourseStep(course, session, input) {
  const step = courseStep(course, session);
  if (step.kind === "finished") return session;
  const card = course.cards.get(step.id);
  const expected = step.kind === "check" ? card.word.lemma : card.target;
  const correct = input !== null && matchesCourseAnswer(input, expected);
  // Only the selected attempt changes. Keep the saved snapshot immutable
  // without requiring structuredClone in older mobile WebViews.
  const next = { ...session, attempts: { ...session.attempts } };
  const attempt = { ...session.attempts[step.id] };
  if (step.kind !== "check") next.attempts[step.id] = attempt;
  if (step.kind === "recall") {
    next.attempts[step.id] = { correct, stage: correct ? "done" : "copy" };
  } else if (step.kind === "check") {
    next.checkCorrect = correct;
    next.finished = true;
  } else if (step.kind === "retry") {
    attempt.recalledAfterCopy = correct;
    attempt.stage = correct ? "done" : "cram";
  } else if (correct) {
    attempt.stage = { copy: "retry", cram: "cramAgain", cramAgain: "done" }[step.kind];
  } else {
    return session;
  }
  next.finished = courseStep(course, next).kind === "finished";
  return next;
}
