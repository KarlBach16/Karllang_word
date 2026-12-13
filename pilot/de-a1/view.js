// Standalone preview. The vocabulary and answer form are shared with the app,
// but this pilot has its own local history and never opens the production SDK.
const SETTINGS = { studyLang: DE_A1_PILOT.studyLang };
const course = compileCourse(DE_A1_PILOT, WORDS_DE_A1, buildStudyForm);
const key = "pilot." + course.course.id + ".v" + course.course.version;
const root = document.querySelector("#screen");
const pos = { Nomen:"명사 · 정관사 포함", Verb:"동사 · 기본형", Adjektiv:"형용사", Adverb:"부사",
  Präposition:"전치사", Pronomen:"대명사", Interjektion:"감탄사", Konjunktion:"접속사" };
const modes = { recall:"첫 회상", copy:"보고 따라쓰기", retry:"다시 떠올리기", cram:"집중 연습 1 / 2",
  cramAgain:"집중 연습 2 / 2", check:"문장으로 확인하기" };
const tones = ["var(--color-primary)", "var(--color-secondary)", "#e68f26", "var(--track)"];
const escape = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const num = n => String(n).padStart(2, "0");
const lessonById = id => course.lessons.find(item => item.id === id);
let historyData = [];
let saved = null;
let session;
let today;
let blocked = false;
const view = html => {
  root.innerHTML = html;
  document.body.classList.toggle("study-session-active", !!root.querySelector("#mainCard"));
  document.body.classList.toggle("study-phase-answer", !!root.querySelector("#next"));
  root.focus({ preventScroll:true });
  window.scrollTo(0, 0);
};

function home() {
  today = courseDay();
  try {
    saved = localStorage.getItem(key);
    historyData = saved === null ? [] : JSON.parse(saved);
    if (!Array.isArray(historyData) || historyData.some((day, i) => !Number.isInteger(day.day) ||
        day.day > today || day.day <= historyData[i-1]?.day || !day.attempts ||
        ![...day.fresh, ...day.review].every(id => course.cards.has(id)))) throw Error();
    session = planCourseDay(course, historyData, today);
    blocked = false;
  } catch {
    blocked = true;
    view('<div class="panel">시범 기록과 기기 날짜를 확인할 수 없습니다. 저장 공간과 날짜를 확인한 뒤 다시 열어 주세요.</div>');
    return;
  }
  const memory = courseMemory(historyData);
  const stats = courseStats(course, historyData, today);
  const labels = ["기억 정착", "회상 가능", "학습 중", "미학습"];
  const sizes = [stats.retained, stats.recalled, stats.learning, stats.unseen];
  const lesson = lessonById(session?.lessonId);
  const inProgress = session && Object.keys(session.attempts).length > 0;
  const day = historyData.length + (historyData.at(-1)?.day === today ? 0 : 1);
  const title = !session ? "오늘 분량을 마쳤어요" : session.finished ? "오늘의 훈련 완료" : lesson?.title || "기억을 확인하는 날";
  const due = memory.size ? Math.min(...Array.from(memory.values(), state => state.due)) : null;
  const detail = !session ? "다음 복습은 " + Math.max(1,due - today) + "일 뒤예요." :
    session.finished ? "도움 없이 기억해 낸 단어를 확인하세요." :
    lesson?.goal || "기억하고 있는 단어부터 확인하고, 막힌 단어만 다시 연습해요.";
  const current = lesson ? course.course.units.find(u => u.id === lesson.unitId) : null;
  view(`
    <div class="grid">
      <article class="panel hero">
        <span class="label">오늘의 훈련 · ${day}일차</span>
        <h1>${title}</h1><p>${detail}</p>
        ${session ? `<div class="row"><span>복습 <strong>${session.review.length}</strong></span><span>새 단어 <strong>${session.fresh.length}</strong></span></div>
        <button class="btn btn-primary action" id="start">${session.finished ? "오늘의 결과 보기" : inProgress ? "이어서 연습하기" : "훈련 시작하기"}</button>` : ""}
      </article>
      <section class="panel">
        <div class="row"><h2>나의 어휘 성장</h2><small>${memory.size} / ${course.cards.size} 학습</small></div>
        <div class="bar">${sizes.map((n,i)=>`<i style="width:${100*n/course.cards.size}%;--tone:${tones[i]}"></i>`).join("")}</div>
        ${labels.map((label,i)=>`<div class="line"><span><i class="dot" style="--tone:${tones[i]}"></i>${label}</span><b>${sizes[i]}개</b></div>`).join("")}
        <p class="note">서로 다른 두 학습일에 연속으로 첫 시도에 맞히면 기억 정착으로 표시해요.</p>
        ${stats.change === null ? "" : `<p class="label">7일 전보다 기억 정착 ${stats.change > 0 ? "+" : ""}${stats.change}개</p>`}
        ${historyData.length ? '<button class="report-link" id="report">첫 14일 학습 기록</button>' : ""}
      </section>
    </div>
    <div class="row section"><h2>첫 100단어 과정</h2><small>10개 레슨 · 복습일 4일</small></div>
    ${course.course.units.map((unit,i)=>`
      <details ${(current ? current.id === unit.id : i === 0) ? "open" : ""}>
        <summary><small>${num(i+1)}</small><span>${unit.title}</span><small>${unit.lessons.flatMap(l=>l.items).filter(x=>memory.has(x.wordId)).length} / 20</small></summary>
        <p class="task">${unit.task}</p>
        ${unit.lessons.map(l=>`
          <button class="lesson" data-lesson="${l.id}">
            <div class="row"><h3>${l.title}</h3><span class="badge">${l.id === lesson?.id && !session.finished ? "오늘" : l.items.filter(x=>memory.has(x.wordId)).length + " / 10"}</span></div>
            <p>${l.goal}</p>
          </button>`).join("")}
      </details>`).join("")}`);
  root.querySelector("#start")?.addEventListener("click", practice);
  root.querySelector("#report")?.addEventListener("click", showReport);
  root.querySelectorAll("[data-lesson]").forEach(b => b.onclick = () => outline(lessonById(b.dataset.lesson)));
}

function model(lesson) {
  return `<div class="example"><div class="de" lang="de">${escape(lesson.model.de)}</div><p>${escape(lesson.model.ko)}</p></div>`;
}

function outline(lesson) {
  const memory = courseMemory(historyData);
  const items = lesson.items.map(x => course.cards.get(x.wordId));
  // A lesson preview must not reveal answers to pending review prompts.
  const pending = new Set(session?.review.filter(id => !session.attempts[id]) || []);
  const visible = id => memory.has(id) && !pending.has(id);
  const learned = !pending.size && items.every(x => visible(x.word.id));
  view(`<section class="practice panel"><span class="label">레슨 ${course.lessons.indexOf(lesson)+1}</span>
    <h1>${lesson.title}</h1><p>${lesson.goal}</p>
    ${learned ? model(lesson) : '<p class="note">아직 배우지 않은 단어와 복습을 앞둔 단어는 정답을 숨겨 두었어요.</p>'}
    <div class="words">${items.map(x => `<div class="line"><b>${escape(x.cue)}</b><span>${visible(x.word.id) ? escape(x.target) : pos[x.word.pos]}</span></div>`).join("")}</div>
    ${lesson.reuseIds.length ? '<p class="note">앞에서 배운 표현과 연결하기 · ' + lesson.reuseIds.map(id=>escape(course.cards.get(id).cue)).join(" / ") + '</p>' : ""}
    ${lesson.id === session?.lessonId ? '<button class="btn btn-primary action" id="start">오늘의 훈련</button>' : ""}
    <button class="subtle" id="back">전체 과정 보기</button></section>`);
  root.querySelector("#start")?.addEventListener("click", practice);
  root.querySelector("#back").onclick = home;
}

function save(next) {
  const updated = historyData.filter(day => day.day !== today).concat(next);
  try {
    if (localStorage.getItem(key) !== saved || courseDay() !== today) {
      home();
      return false;
    }
    const raw = JSON.stringify(updated);
    localStorage.setItem(key, raw);
    saved = raw;
    historyData = updated;
    session = next;
    return true;
  } catch {
    root.querySelector("#feedback").textContent = "저장되지 않았어요. 공간을 확보한 뒤 다시 시도하세요.";
    return false;
  }
}

function practice() {
  if (blocked || today !== courseDay()) return home();
  const step = courseStep(course, session);
  if (step.kind === "finished") return results();
  const check = step.kind === "check";
  const assisted = ["copy","cram","cramAgain"].includes(step.kind);
  const card = course.cards.get(step.id);
  const ghost = step.kind === "cramAgain" ? buildFirstLetterGhostHtmlForCram(card.target)
    : step.kind === "cram" ? buildFullGhostHtml(card.target)
    : assisted ? escape(card.target) : "";
  const count = session.fresh.length + session.review.length;
  const done = Object.values(session.attempts).filter(a => a.stage === "done").length;
  const label = step.kind === "recall" ? (session.fresh.includes(step.id) ? "새 단어" : "복습") : "연습";
  view(`<section class="practice">
    <article id="mainCard" class="card">
      <div class="session-progress">완료 ${done} / ${count}</div>
      <div class="card-level-badge">${label} · ${modes[step.kind]}</div>
      <h1 class="question">${escape(check ? step.lesson.check.ko : card.cue)}</h1>
      <div class="hint">${check ? "빈칸에 들어갈 단어만 입력하세요." : pos[card.word.pos]}</div>
      ${check ? `<p class="de" lang="de">${escape(step.lesson.check.sentence)}</p>` : ""}
      ${assisted ? `<div class="example"><div class="de" lang="de">${escape(card.target)}</div><p lang="de">${escape(card.example)}</p></div>` : ""}
      <div id="inputArea" class="input-area">
        <div class="copy-wrapper">
          <span id="copyGhost" class="copy-ghost" aria-hidden="true" lang="de">${ghost}</span>
          <input type="text" id="answerInput" aria-label="독일어 답" lang="de" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
        </div>
      </div>
      <div id="feedback" role="status" class="feedback"></div>
      <div class="button-group">
        ${step.kind === "copy" ? "" : '<button class="btn btn-primary" id="mainBtn">확인</button>'}
        ${assisted ? "" : '<button class="btn btn-secondary" id="skipBtn">정답 보기</button>'}
      </div>
    </article>
    <button class="subtle" id="back">오늘 화면으로 돌아가기</button>
  </section>`);
  const input = root.querySelector("#answerInput");
  const feedback = root.querySelector("#feedback");
  root.querySelector("#back").onclick = home;
  function submit(value) {
    if (!input.isConnected) return;
    if (value !== null && !value.trim()) {
      feedback.textContent = "답을 입력해 주세요.";
      return;
    }
    const next = answerCourseStep(course, session, value);
    if (next === session) {
      feedback.textContent = "관사와 대소문자까지 맞춰 다시 써 보세요.";
      input.select();
      return;
    }
    if (!save(next)) return;
    if (assisted || (!check && session.attempts[step.id].stage === "copy")) return practice();
    const correct = check ? session.checkCorrect : session.attempts[step.id].stage === "done";
    const detail = check ? step.lesson.check.sentence.replace("___",card.word.lemma) : card.example;
    view(`<article id="mainCard" class="practice card ${correct ? "card-correct" : "card-wrong"}">
      <div class="session-progress">${correct ? "정답이에요" : "정답을 확인해 보세요"}</div>
      <h1 class="question" lang="de">${escape(card.target)}</h1><div class="hint">${escape(card.cue)}</div>
      <p class="de" lang="de">${escape(detail)}</p>
      <div class="button-group"><button class="btn btn-primary" id="next">${next.finished ? "결과 보기" : "계속하기"}</button></div>
    </article>`);
    root.querySelector("#next").onclick = practice;
  }
  const confirm = () => submit(input.value);
  bindAnswerInput(input, {
    getTarget: () => assisted ? card.target : "",
    onAutoSubmit: confirm,
    onEnter: confirm,
  });
  root.querySelector("#mainBtn")?.addEventListener("click", confirm);
  root.querySelector("#skipBtn")?.addEventListener("click", () => submit(null));
  input.focus({ preventScroll:true });
}

function results() {
  const entries = Object.entries(session.attempts);
  const correct = entries.filter(([,a])=>a.correct).length;
  const earlier = courseMemory(historyData, today-1);
  const recovered = entries.filter(([id,a])=>a.correct && earlier.get(id)?.streak === 0);
  const settled = entries.filter(([id,a])=>a.correct && earlier.get(id)?.streak === 1);
  const missed = entries.filter(([,a])=>!a.correct);
  const lesson = lessonById(session.lessonId);
  const latest = courseMemory(historyData);
  const nextReview = [...latest.values()].filter(s => s.due <= today + 1).length;
  const later = course.lessons.find(l => l.items.some(item => !latest.has(item.wordId)));
  const tomorrow = course.course.reviewDays.includes(historyData.length + 1) && nextReview
    ? null : later;
  const checkpoint = pilotCheckIn(historyData.length).length > 0;
  view(`<section class="practice result">
    <div class="finished">
      <svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true">
        <circle cx="21" cy="21" r="21" fill="var(--color-primary)"/>
        <path d="M12 21l6 6 12-13" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      </svg>
      <h1>오늘의 훈련 완료</h1>
    </div>
    <div class="panel">
    <h2>오늘의 첫 시도</h2>
    <div class="line"><span>스스로 떠올린 단어</span><b>${correct} / ${entries.length}개</b></div>
    <div class="line"><span>정답률</span><b>${Math.round(100*correct/entries.length)}%</b></div>
    <p class="note">따라쓰기와 문장 확인은 제외했어요.</p>
    ${recovered.length ? `<p>지난번에 놓쳤던 ${recovered.length}개를 이번에는 혼자 맞혔어요.</p>` : ""}
    ${settled.length ? `<p>서로 다른 날에 연속으로 기억한 단어가 ${settled.length}개 늘었어요.</p>` : ""}
    ${lesson ? model(lesson) : ""}
    </div>
    ${missed.length ? `<div class="panel"><h3>다음 복습에서 다시 확인할 단어</h3><div class="words">${missed.map(([id])=>{
      const card = course.cards.get(id);
      return `<div class="line"><b lang="de">${escape(card.target)}</b><span>${escape(card.cue)}</span></div>`;
    }).join("")}</div></div>` : ""}
    <div class="panel">
      <h3>내일의 훈련</h3>
      <p>복습 ${Math.min(nextReview,20)}개${tomorrow ? " · " + tomorrow.title : ""}</p>
    </div>
    <button class="btn btn-primary action" id="back">나의 성장 확인하기</button>
    ${checkpoint ? '<button class="btn btn-secondary action" id="report">학습 기록 보기 · 짧은 소감 남기기</button>' : ""}
  </section>`);
  root.querySelector("#back").onclick = home;
  root.querySelector("#report")?.addEventListener("click", showReport);
}

function showReport() {
  if (blocked || today !== courseDay()) return home();
  const storageKey = (day, name) => `${key}.checkIn.${day}.${name}`;
  const read = () => pilotReport(course, historyData, (day, name) => localStorage.getItem(storageKey(day, name)));
  const score = ({correct, total}) => total ? `${Math.round(1000*correct/total)/10}% (${correct}/${total})` : "기록 없음";
  let report;
  try {
    report = read();
  } catch {
    view('<div class="panel">학습 기록을 읽지 못했어요. 브라우저 저장소를 확인해 주세요.</div>');
    return;
  }
  const days = report.days;
  const latest = days.at(-1);
  const dayStatus = day => day.finished ? "완료" : historyData[day.number-1].day === today ? "진행 중" : "미완료";
  function checkIn(day) {
    return pilotCheckIn(day.number).map(name => {
      const [prompt, ...choices] = pilotQuestions[name];
      return `<label>${prompt}
        <select data-name="${name}" data-index="${day.number - 1}">
          <option value="">응답 안 함</option>
          ${choices.map(text => `<option ${day.responses[name] === text ? "selected" : ""}>${text}</option>`).join("")}
        </select>
      </label>`;
    }).join("");
  }
  view(`<section class="practice report">
    <div class="panel">
      <div class="row"><h1>첫 14일 학습 기록</h1><small>${days.length} / 14일</small></div>
      <div class="line"><span>첫 시도 정답률</span><b>${score(report.firstTry)}</b></div>
      <div class="line"><span>다음 날 정답률</span><b>${score(report.nextDay)}</b></div>
      <div class="line"><span>${latest.number}일차 기억 정착</span><b>${latest.retained}개</b></div>
      <p class="note">다음 날 정답률은 새 단어를 배운 다음 날 복습한 첫 시도만 집계해요.</p>
    </div>
    <div class="row section"><h2>날짜별 기록</h2><small>소감은 선택 사항이에요</small></div>
    ${days.slice().reverse().map(day => `
      <details ${day === latest ? "open" : ""}>
        <summary><span>${day.number}일차 · ${day.date.slice(5).replace("-", "/")}</span>
          <small>${dayStatus(day)}</small>
        </summary>
        <div class="line"><span>첫 시도</span><b>${score(day.firstTry)}</b></div>
        <div class="bar"><i style="width:${100*day.firstTry.correct/(day.firstTry.total || 1)}%;--tone:var(--color-primary)"></i></div>
        <div class="line"><span>복습</span><b>${score(day.review)}</b></div>
        <div class="line"><span>전날 배운 단어</span><b>${score(day.nextDay)}</b></div>
        <div class="line"><span>기억 정착</span><b>${day.retained}개</b></div>
        ${checkIn(day)}
        <p role="status"></p>
      </details>`).join("")}
    <button id="download" class="btn btn-secondary action">학습 기록 저장하기 (JSON)</button>
    <p class="note" id="exportNote" role="status">날짜별 통계와 선택한 소감만 파일로 저장해요. 입력한 단어는 포함하지 않아요.</p>
    <button class="subtle" id="back">오늘 화면으로 돌아가기</button>
  </section>`);
  root.querySelector("#back").onclick = home;
  root.querySelectorAll("select").forEach(select => {
    select.onchange = () => {
      const { index, name } = select.dataset;
      const target = storageKey(historyData[index].day, name);
      const status = select.closest("details").querySelector('[role="status"]');
      try {
        if (select.value) localStorage.setItem(target, select.value);
        else localStorage.removeItem(target);
        days[index].responses[name] = select.value;
        status.textContent = "이 브라우저에 저장했어요.";
      } catch {
        select.value = days[index].responses[name] || "";
        status.textContent = "저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.";
      }
    };
  });
  root.querySelector("#download").onclick = () => {
    try {
      const file = new Blob([JSON.stringify(read(), null, 2)], { type:"application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = `KarlLang-A1-${latest.date}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      root.querySelector("#exportNote").textContent = "기록 파일을 만들지 못했어요. 브라우저 설정을 확인해 주세요.";
    }
  };
}

document.querySelector("#home").onclick = home;
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && today !== courseDay()) home();
});
home();
