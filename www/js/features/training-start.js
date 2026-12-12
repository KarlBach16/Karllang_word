// Training mode entry and word-pool selection.

function handleTrainingStart() {
  const pack = t() || {};
  const selectedTrainingMode =
    DOM.trainingModeSelect && DOM.trainingModeSelect.value
      ? DOM.trainingModeSelect.value
      : "cram";

  if (selectedTrainingMode === "word_drop") {
    startWordDrop();
    return;
  }

  const useMistakes =
    DOM.trainingSourceMistakes &&
    DOM.trainingSourceMistakes.classList.contains("is-on");
  const useHard =
    DOM.trainingSourceHard &&
    DOM.trainingSourceHard.classList.contains("is-on");
  const useBookmark =
    DOM.trainingSourceBookmark &&
    DOM.trainingSourceBookmark.classList.contains("is-on");

  // 🔴 체크박스 전부 해제 상태
  if (!useMistakes && !useHard && !useBookmark) {
    const msg = trKey(
      "training_select_target_warning",
      "훈련할 대상을 하나 이상 선택해 주세요.",
    );

    if (DOM.trainingSummary) {
      DOM.trainingSummary.textContent = msg;
      DOM.trainingSummary.dataset.tone = "warning";
      DOM.trainingSummary.style.color = "#e11d48"; // 경고색 유지
    } else {
      alert(msg);
    }
    return;
  }

  // 기본 상태로 리셋
  if (DOM.trainingSummary) {
    DOM.trainingSummary.dataset.tone = "default";
    DOM.trainingSummary.style.color = "#6b7280";
    DOM.trainingSummary.textContent = "";
  }

  // 🔹 1) 통계 + 단어 맵
  const allStats = getWordStatsAll(); // { id: { ... } }
  const allWords = getAllWords();

  const mapById = {};
  allWords.forEach((w) => {
    // 현재 학습 언어에 form 있는 단어만 대상으로
    if (belongsToCurrentStudyLang(w)) {
      mapById[String(w.id)] = w;
    }
  });

  // 🔹 2) 최근성 + 점수 기준으로 후보 뽑기
  const ONE_DAY = 24 * 60 * 60 * 1000;
  const RECENT_DAYS = 30; // 최근 30일
  const RECENT_MS = RECENT_DAYS * ONE_DAY;

  // 기본 상수(상한선): 드롭다운 없을 때 fallback
  const MAX_TRAINING_WORDS = 50;

  const now = Date.now();
  const items = [];

  for (const [id, rawStats] of Object.entries(allStats)) {
    const word = mapById[id];
    if (!word) continue;

    const stats = {
      hardCount: rawStats.hardCount || 0,
      wrongAttempts: rawStats.wrongAttempts || 0,
      bookmarked: !!rawStats.bookmarked,
      lastWrongAt: rawStats.lastWrongAt || 0,
      lastHardAt: rawStats.lastHardAt || 0,
    };

    const recent = (stamp) => !stamp || now - stamp <= RECENT_MS;
    const wrong = useMistakes && stats.wrongAttempts > 0 && recent(stats.lastWrongAt);
    const hard = useHard && stats.hardCount > 0 && recent(stats.lastHardAt);
    if (!wrong && !hard && !(useBookmark && stats.bookmarked)) continue;

    const st = getWordState(word);
    const score = (hard ? stats.hardCount : 0) + (wrong ? stats.wrongAttempts : 0);
    items.push({
      word,
      state: st,
      recentAt: Math.max(wrong ? stats.lastWrongAt : 0, hard ? stats.lastHardAt : 0),
      score,
    });
  }

  // 🔴 필터 후 아무것도 없으면 안내 메시지
  if (items.length === 0) {
    const msg =
      pack.training_no_match || "No words match the selected conditions.";

    if (DOM.trainingSummary) {
      DOM.trainingSummary.textContent = msg;
      DOM.trainingSummary.dataset.tone = "warning";
      DOM.trainingSummary.style.color = "#e11d48";
    } else {
      alert(msg);
    }
    return;
  }

  // 🔹 3) 점수 기준 정렬 (score ↓, 그다음 최근에 틀린 순)
  items.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;

    return b.recentAt - a.recentAt;
  });

  // 🔹 4) 드롭다운에서 "훈련 단어 수" 읽기 (없으면 기본 50개)
  let maxTrainingWords = MAX_TRAINING_WORDS;
  if (DOM.trainingCountSelect && DOM.trainingCountSelect.value) {
    const v = parseInt(DOM.trainingCountSelect.value, 10);
    if (!Number.isNaN(v) && v > 0) {
      maxTrainingWords = v;
    }
  }

  const selectedItems = items.slice(0, maxTrainingWords);

  if (typeof triggerHaptic === "function") triggerHaptic("medium");
  TRAINING_MODE_ACTIVE = true;
  TRAINING_MODE_KIND = "cram";
  updateStudyStartSummary();

  TRAINING_MIX_WORDS = [];
  TRAINING_MIX_INDEX = 0;
  TRAINING_MIX_STEP = 0;

  // 🔹 7) 현재는 깜지 모드만 사용
  const words = selectedItems.map((item) => item.word);
  TRAINING_CRAM_WORDS = words;
  TRAINING_CRAM_INDEX = 0;
  TRAINING_CRAM_REPEAT_TOTAL = 3;
  TRAINING_CRAM_REPEAT_INDEX = 0;

  APP_STATE.totalTarget = words.length;
  APP_STATE.completed = 0;
  APP_STATE.newCount = 0;
  APP_STATE.reviewCount = 0;
  APP_STATE.sessionWrongWords = [];

  logAnalyticsEvent("start_training_session", {
    ...getTrainingAnalyticsParams("cram", {
      target_count: words.length,
    }),
    repeat_count: TRAINING_CRAM_REPEAT_TOTAL,
  });

  if (DOM.trainingSummary) {
    DOM.trainingSummary.dataset.tone = "default";
    DOM.trainingSummary.style.color = "#6b7280";
    DOM.trainingSummary.textContent =
      `깜지 모드: ${words.length}개 단어를 ` +
      `${TRAINING_CRAM_REPEAT_TOTAL}회씩 따라쓰기 합니다.`;
  }

  showView("study");
  showCramQuestion();
  return;
}

function belongsToCurrentStudyLang(word) {
  if (!word || !word.lemma) return false;
  const study = (SETTINGS.studyLang || "de").toLowerCase();

  // 원어는 word.lang과 lemma로 판정한다. meanings는 번역용이라 원어 키가 없을 수 있다
  // (예: 폴란드어 데이터에는 meanings.pl이 없다). 현재 13개 언어 데이터는 모두
  // lang/lemma를 갖고 있어 legacy fallback은 두지 않는다.
  return String(word.lang || "").toLowerCase() === study;
}
