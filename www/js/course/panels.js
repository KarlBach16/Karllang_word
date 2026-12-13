// All platforms render the same labels, counts and actions. No answer keys
// leave the study engine until a word has been attempted.
function courseLanguageLabel() {
  const lang = getCurrentStudyLang();
  return t()["study_lang_" + lang] || getUiLangLabel(lang, SETTINGS.uiLang);
}

function courseLevelPicker() {
  const courses = availableCourses();
  const language = courseLanguageLabel();
  return {
    title: "과정 레벨",
    value: selectedCourse().level,
    options: COURSE_LEVELS.map(value => {
      const disabled = !courses.some(c => c.level === value);
      const label = language + " " + getCefrDisplayLabel(value) + (disabled ? " · 준비 중" : "");
      return { value, label, disabled };
    }),
  };
}

function courseProgressRows(run) {
  return availableCourses().map(definition => {
    const label = getCefrDisplayLabel(definition.level);
    try {
      const other = definition === run.definition ? run : readCourseRun(definition);
      return [label, `${courseMemory(other.history).size} / ${other.course.cards.size}개`];
    } catch {
      return [label, "기록 확인 필요"];
    }
  });
}

function coursePanels(run, home, finished, free) {
  const panels = { tabs: [], selected: free ? 1 : 0, cards: [] };
  if (!home && !finished) panels.tabs = ["과정 학습", "자유 학습"];
  if (free && !home && !finished) return panels;
  const { course, history, session, today } = run;
  const stats = courseStats(course, history, today);
  const total = course.cards.size;
  const seen = total - stats.unseen;
  const name = courseLanguageLabel() + " " + getCefrDisplayLabel(run.definition.level);
  if (home) {
    const week = history.filter(d => d.day > today - 7).flatMap(d => Object.values(d.attempts));
    const rows = [
      ["기억 정착", `${stats.retained}개`], ["회상 가능", `${stats.recalled}개`],
      ["학습 중", `${stats.learning}개`], ["미학습", `${stats.unseen}개`],
      ["최근 7일 첫 시도 정답률", week.length ? Math.round(100*week.filter(a=>a.correct).length/week.length) + "%" : "기록 없음"],
    ];
    if (stats.change !== null) rows.push(["7일 전 대비 기억 정착", `${stats.change > 0 ? "+" : ""}${stats.change}개`]);
    panels.cards.push({
      title: "나의 어휘 성장", caption: `${name} 과정 · ${seen} / ${total}개`,
      detail: "서로 다른 날 두 번 연속 첫 시도에 맞히면 기억 정착으로 표시해요.",
      progress: seen / total, rows,
    });
    if (availableCourses().length > 1) {
      panels.cards.push({ title: `${courseLanguageLabel()} 레벨별 과정 진도`, rows: courseProgressRows(run) });
    }
    return panels;
  }

  const lesson = course.lessons.find(l => l.id === session?.lessonId);
  const todayEntries = Object.values(session?.attempts || {});
  const count = todayEntries.length;
  const correct = todayEntries.filter(a => a.correct).length;
  const day = history.length + (history.at(-1)?.day === today ? 0 : 1);

  if (finished) {
    const missed = Object.entries(session.attempts).filter(([,a]) => !a.correct);
    const next = planCourseDay(course, history, today + 1);
    const tomorrow = course.lessons.find(l => l.id === next?.lessonId);
    panels.cards.push({
      title: "오늘의 과정 완료", caption: name,
      detail: lesson ? lesson.model.de + "\n" + lesson.model.ko : "오늘의 복습을 마쳤어요.",
      rows: [["첫 시도 정답", `${correct} / ${count}개`], ["기억 정착", `${stats.retained} / ${total}개`]],
    });
    if (missed.length) panels.cards.push({
      title: "다시 확인할 단어",
      rows: missed.map(([id]) => [course.cards.get(id).target, course.cards.get(id).cue]),
    });
    panels.cards.push({
      title: "내일의 학습",
      detail: next ? [`복습 ${next.review.length}개`, tomorrow?.title].filter(Boolean).join(" · ") : "내일은 예정된 복습이 없어요.",
      action: "course_growth", button: "나의 성장 확인하기",
    });
    return panels;
  }

  const memory = courseMemory(history);
  const due = Math.min(...Array.from(memory.values(), state => state.due));
  panels.cards.push({
    levelPicker: courseLevelPicker(), caption: session ? day + "일차" : `총 ${total}개`,
    title: !session ? "오늘 분량을 마쳤어요" : session.finished ? "오늘의 과정 완료" : lesson?.title || "기억을 확인하는 날",
    detail: !session ? `다음 복습은 ${due-today}일 뒤예요.` : session.finished
      ? `첫 시도에서 ${count}개 중 ${correct}개를 맞혔어요.`
      : lesson?.goal || "앞에서 배운 단어를 떠올려 보세요.",
    rows: session && !session.finished ? [["오늘의 학습", `복습 ${session.review.length}개 · 새 단어 ${session.fresh.length}개`]] : [],
    ...(session ? { action: "course_start", button: session.finished ? "오늘의 결과 보기" :
      count ? "이어서 학습하기" : "오늘의 학습 시작하기" } : {}),
  });

  panels.cards.push({
    title: `나의 학습 과정 · ${seen} / ${total}개`, progress: seen / total,
    rows: course.lessons.map((l, index) => {
      const n = l.items.filter(i => memory.has(i.wordId)).length;
      const status = lesson === l && !session.finished ? "오늘" : `${n} / ${l.items.length}`;
      return [`${index + 1}. ${l.title}`, status];
    }),
  });
  return panels;
}

function renderCoursePanels() {
  const study = document.getElementById("courseStudy");
  const growth = document.getElementById("courseHome");
  if (!study || !growth) return;
  const home = APP_STATE.currentView === "user";
  const finished = APP_STATE.phase === "FINISHED" && !!APP_STATE.courseRun;
  const ready = APP_STATE.currentView === "study" && APP_STATE.phase === "READY" && !TRAINING_MODE_ACTIVE;
  const free = safeGet(STORAGE_KEYS.STUDY_PATH) === "free";
  let panels = null;
  if (courseAvailable() && (ready || home || finished)) {
    try {
      panels = coursePanels(APP_STATE.courseRun || readCourseRun(), home, finished, free);
    } catch (error) {
      console.warn("[course] Cannot load local progress", error);
      if (!home) panels = { tabs: ["과정 학습","자유 학습"], selected: free ? 1 : 0,
        cards: free ? [] : [{ levelPicker: courseLevelPicker(), title: "과정 기록을 열 수 없어요",
          detail: "기기 날짜와 저장 공간을 확인해 주세요. 자유 학습은 계속할 수 있어요." }] };
    }
  }
  APP_STATE.coursePanels = panels;
  const target = home ? growth : study;
  study.hidden = home || !panels;
  growth.hidden = !home || !panels;
  DOM.studyView.classList.toggle("course-layout", !study.hidden && !!panels?.cards.length);
  const pause = document.getElementById("coursePause");
  pause.hidden = !APP_STATE.courseRun || finished;
  pause.onclick = showReadyState;
  if (panels) {
    target.replaceChildren();
    const add = (parent, tag, text, cls) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text) el.textContent = text;
      parent.append(el);
      return el;
    };
    if (panels.tabs.length) {
      const tabs = add(target, "div", "", "course-tabs");
      panels.tabs.forEach((label, i) => {
        const button = add(tabs, "button", label);
        button.setAttribute("aria-pressed", String(i === panels.selected));
        button.onclick = () => courseAction(i ? "course_free" : "course_guided");
      });
    }
    for (const card of panels.cards) {
      const section = add(target, "section", "", "course-panel");
      if (card.levelPicker) {
        const picker = card.levelPicker;
        const row = add(section, "div", "", "course-level");
        const select = add(row, "select", "");
        select.setAttribute("aria-label", picker.title);
        for (const item of picker.options) {
          const option = add(select, "option", item.label);
          option.value = item.value;
          option.disabled = item.disabled;
        }
        select.value = picker.value;
        select.onchange = () => courseAction("course_level", select.value);
        if (card.caption) add(row, "small", card.caption);
      } else if (card.caption) add(section, "small", card.caption);
      add(section, "h2", card.title);
      if (card.detail) add(section, "p", card.detail);
      if (card.progress !== undefined) {
        const progress = add(section, "progress");
        progress.value = card.progress;
        progress.setAttribute("aria-label", card.title);
      }
      for (const [label, value] of card.rows || []) {
        const row = add(section, "div", "", "course-row");
        add(row, "span", label);
        add(row, "b", value);
      }
      if (card.action) add(section, "button", card.button, "btn btn-primary").onclick = () => courseAction(card.action);
    }
  }
  scheduleNativeChromeUpdate();
}

function courseAction(action, value) {
  if (!courseAvailable()) return;
  if (APP_STATE.currentView !== "study") return;
  if (action === "course_level") {
    const picker = APP_STATE.coursePanels?.cards[0]?.levelPicker;
    if (APP_STATE.phase !== "READY" || !picker || picker.value === value ||
        !picker.options.some(o => o.value === value && !o.disabled) ||
        !availableCourses().some(c => c.level === value)) return;
    if (!safeSet(STORAGE_KEYS.COURSE_LEVEL + getCurrentStudyLang(), value)) {
      renderCoursePanels();
      return showStudySaveError();
    }
    return showReadyState();
  }
  if (!APP_STATE.coursePanels?.cards.some(c => c.action === action) &&
      !(APP_STATE.coursePanels?.tabs.length && ["course_free","course_guided"].includes(action))) return;
  if (action === "course_growth") return showView("user");
  if (!safeSet(STORAGE_KEYS.STUDY_PATH, action === "course_free" ? "free" : "guided")) return showStudySaveError();
  showReadyState();
  if (action === "course_start") startCourse();
}
