// CEFR label and progress rendering.

// ✅ CEFR 값 표시용 공통 헬퍼
function getCefrDisplayLabel(value) {
  const pack = t() || {};
  return formatCefrLabelForDisplay(value, pack);
}

function refreshCefrRowLabels() {
  if (!DOM.cefrLabels) return;
  ["A1", "A2", "B1", "B2"].forEach((lvl) => {
    const el = DOM.cefrLabels[lvl];
    if (!el) return;
    el.textContent = getCefrDisplayLabel(lvl);
  });
}

function updateCefrProgress() {
  if (!DOM.cefrBars || !DOM.cefrCounts) return;

  const allWordsRaw = getAllWords();
  const allWords = allWordsRaw.filter(belongsToCurrentStudyLang);

  const levels = ["A1", "A2", "B1", "B2"];

  const total = {};
  const practiced = {};
  levels.forEach((lvl) => {
    total[lvl] = 0;
    practiced[lvl] = 0;
  });

  allWords.forEach((w) => {
    const rawLevel = (w.cefr || "").toString().trim().toUpperCase();

    if (!levels.includes(rawLevel)) return;

    total[rawLevel] += 1;

    // Course and free study share one SRS record per word.
    if (getWordState(w).level > 0) practiced[rawLevel]++;
  });

  levels.forEach((lvl) => {
    const bar = DOM.cefrBars[lvl];
    const label = DOM.cefrCounts[lvl];
    if (!bar || !label) return;

    const count = practiced[lvl];
    const percent = total[lvl] ? (count / total[lvl]) * 100 : 0;
    bar.style.width = `${percent}%`;
    label.textContent = `${count}/${total[lvl]}`;
  });
}
