// Course order and independent recall are local to a profile. The first
// attempt also updates the app's normal SRS, attendance and syncable stats.
// Register reviewed curricula here. A vocabulary list alone is not a course.
const COURSE_CATALOG = [DE_A1_PILOT];
const COURSE_LEVELS = ["A1", "A2", "B1", "B2"];
const compiledCourses = new Map();

function availableCourses() {
  const lang = getCurrentStudyLang();
  return COURSE_CATALOG.filter(c => c.studyLang === lang && c.uiLang === SETTINGS.uiLang)
    .sort((a, b) => COURSE_LEVELS.indexOf(a.level) - COURSE_LEVELS.indexOf(b.level));
}

function selectedCourse() {
  const courses = availableCourses();
  const saved = safeGet(STORAGE_KEYS.COURSE_LEVEL + getCurrentStudyLang());
  return courses.find(c => c.level === saved) || courses[0];
}

function courseAvailable() {
  return availableCourses().length > 0;
}

function courseHistoryKey(definition) {
  // Retain the original German A1 key. The profile prefix is applied by safeGet/safeSet.
  return `karllang_course_${definition.studyLang}_${definition.level.toLowerCase()}_v1`;
}

function readCourseRun(definition = selectedCourse()) {
  if (!definition || !availableCourses().includes(definition)) return null;
  if (!compiledCourses.has(definition)) {
    const words = getAllWords().filter(w => w.cefr === definition.level);
    compiledCourses.set(definition, compileCourse(definition, words, buildStudyForm));
  }
  const course = compiledCourses.get(definition);
  const key = courseHistoryKey(definition);
  const today = nowDay();
  const profile = profilePrefix();
  const raw = safeGet(key);
  const history = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(history)) throw Error("Invalid course history");
  for (const [i, day] of history.entries()) {
    const ids = [...day.review, ...day.fresh];
    if (!Number.isInteger(day.day) || day.day > today || day.day <= history[i-1]?.day ||
        typeof day.finished !== "boolean" || !ids.length || new Set(ids).size !== ids.length ||
        ids.some(id => !course.cards.has(id)) ||
        (day.lessonId && !course.lessons.some(l => l.id === day.lessonId)) ||
        Object.entries(day.attempts).some(([id, a]) => !ids.includes(id) ||
          typeof a.correct !== "boolean" || !["done","copy","retry","cram","cramAgain"].includes(a.stage))) {
      throw Error("Invalid course session");
    }
  }
  return { definition, course, key, profile, today, raw, history, session: planCourseDay(course, history, today) };
}

function courseRunCurrent(run) {
  return run.profile === profilePrefix() && run.today === nowDay() &&
    run.definition === selectedCourse() && run.raw === safeGet(run.key);
}

function saveCourseStep(run, step, next) {
  if (!courseRunCurrent(run)) return false;
  const history = run.history.filter(day => day.day !== run.today).concat(next);
  const raw = JSON.stringify(history);
  let saved;
  if (step.kind === "recall") {
    const word = run.course.cards.get(step.id).word;
    const correct = next.attempts[step.id].correct;
    const item = { word, isNew: getWordState(word).isNew, _sessionAnswerCorrect: correct };
    saved = commitStudyWrites(() => {
      safeSet(run.key, raw);
      incrementTotalViews(word.id);
      persistStudyRating(item, correct ? "normal" : "hard");
    });
  } else {
    // Copy, retries, Cram and the sentence check never score a second time.
    saved = safeSet(run.key, raw);
  }
  if (saved) Object.assign(run, { history, raw, session: next });
  return saved;
}

function startCourse() {
  if (!courseAvailable() || TRAINING_MODE_ACTIVE || APP_STATE.currentView !== "study" ||
      APP_STATE.phase !== "READY") return;
  let run;
  try {
    run = readCourseRun();
  } catch {
    return renderCoursePanels();
  }
  if (!run?.session) return renderCoursePanels();
  APP_STATE.courseRun = run;
  APP_STATE.sessionMode = "typing";
  APP_STATE.totalTarget = run.session.review.length + run.session.fresh.length;
  showCourseQuestion();
}

function showCourseQuestion() {
  const run = APP_STATE.courseRun;
  if (!courseRunCurrent(run)) return showReadyState();
  const { course, session } = run;
  const step = courseStep(course, session);
  if (step.kind === "finished") {
    DOM.answerInput.blur();
    setPhase("FINISHED");
    renderAttendance();
    updateCefrProgress();
    return;
  }
  setPhase("QUESTION");
  const card = course.cards.get(step.id);
  const assisted = ["copy", "cram", "cramAgain"].includes(step.kind);
  const check = step.kind === "check";
  const labels = {
    recall: session.fresh.includes(step.id) ? "새 단어" : "복습",
    retry: "다시 떠올리기", copy: "따라쓰기", cram: "집중 연습 1/2",
    cramAgain: "집중 연습 2/2", check: "문장 확인",
  };
  run.target = assisted ? card.target : "";
  APP_STATE.completed = Object.values(session.attempts).filter(a => a.stage === "done").length;
  DOM.sessionProgress.textContent = `완료 ${APP_STATE.completed} / ${APP_STATE.totalTarget}`;
  DOM.mainCard.style.display = "flex";
  DOM.mainCard.classList.remove("card-correct","card-wrong");
  const badge = document.getElementById("cardLevelBadge");
  badge.style.display = "block";
  badge.textContent = labels[step.kind];
  DOM.questionDisplay.textContent = check ? step.lesson.check.ko : card.cue;
  // Revealing a missed word goes straight to copy, without an answer screen.
  if (step.kind === "copy") appendAnswerActions(card.target, card.word);
  const pos = getPosLabelForLang(normalizePosKey(card.word.pos), "ko") || card.word.pos;
  DOM.hintDisplay.textContent = check ? step.lesson.check.sentence :
    assisted ? card.example : pos + (card.word.pos === "Nomen" ? " · 정관사 포함" : "");
  DOM.feedback.textContent = "";
  DOM.inputArea.style.display = "block";
  DOM.answerInput.value = "";
  DOM.answerInput.disabled = false;
  DOM.answerInput.placeholder = "";
  if (step.kind === "cramAgain") DOM.copyGhost.innerHTML = buildFirstLetterGhostHtmlForCram(card.target);
  else DOM.copyGhost.textContent = run.target;
  DOM.skipBtn.style.display = assisted ? "none" : "inline-block";
  DOM.mainBtn.style.display = step.kind === "copy" ? "none" : "inline-block";
  DOM.mainBtn.disabled = false;
  DOM.mainBtn.textContent = "확인";
  focusInputWithoutScroll(DOM.answerInput);
}

function confirmCourseStep(value) {
  const run = APP_STATE.courseRun;
  if (!run || APP_STATE.currentView !== "study") return;
  if (!courseRunCurrent(run)) return showReadyState();
  if (APP_STATE.phase === "ANSWER") return showCourseQuestion();
  if (APP_STATE.phase !== "QUESTION") return;
  if (value !== null && !value.trim()) {
    DOM.feedback.textContent = "답을 입력해 주세요.";
    return;
  }
  const { course, session } = run;
  const step = courseStep(course, session);
  const next = answerCourseStep(course, session, value);
  if (next === session) {
    DOM.feedback.textContent = "관사와 대소문자를 확인해 주세요.";
    DOM.answerInput.select();
    return;
  }
  if (!saveCourseStep(run, step, next)) return showStudySaveError();
  if (run.target || next.attempts[step.id].stage === "copy") return showCourseQuestion();
  const card = course.cards.get(step.id);
  const check = step.kind === "check";
  const correct = check ? next.checkCorrect : next.attempts[step.id].stage === "done";
  setPhase("ANSWER");
  DOM.answerInput.blur();
  DOM.skipBtn.style.display = "none";
  DOM.mainCard.classList.add(correct ? "card-correct" : "card-wrong");
  renderAnswerWithSpeaker(card.target, card.cue, card.word, "typing");
  DOM.feedback.textContent = check ? step.lesson.check.sentence.replace("___",card.word.lemma) : card.example;
  document.getElementById("cardLevelBadge").textContent = correct ? "정답" : "정답 확인";
  DOM.mainBtn.textContent = next.finished ? "결과 보기" : "계속하기";
}
