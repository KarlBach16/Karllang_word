function getDisplayWordSide(word) {
  const mode = SETTINGS.mode;
  const targetLang = SETTINGS.studyLang || "de";

  const targetText = buildStudyForm(word);
  const meaning = getMeaning(word);

  if (mode === "typing" || mode === "copy") {
    return {
      question: meaning,
      answer: targetText,
      answerLang: targetLang,
    };
  } else {
    return {
      question: targetText,
      answer: meaning,
      answerLang: targetLang,
    };
  }
}

function getTrainingAnalyticsParams(mode, extra = {}) {
  return {
    study_lang: SETTINGS.studyLang,
    ui_lang: CURRENT_LANG,
    training_mode: mode,
    target_count: APP_STATE.totalTarget || 0,
    ...extra,
  };
}

function getPrimaryStudyText(word) {
  if (!word) return "";

  const targetLang = SETTINGS.studyLang || "de";

  let text = "";

  if (targetLang === "de") {
    text = (word.lemma || "").trim();
  } else {
    text = (word.meanings && word.meanings[targetLang]) || word.lemma || "";
  }

  if (!text) return "";

  const idx = text.indexOf(",");
  if (idx !== -1) {
    text = text.slice(0, idx);
  }

  return text.trim();
}

function needsDifferentTypingLanguage() {
  return SETTINGS.mode === "typing" && CURRENT_LANG === getCurrentStudyLang();
}

// A translation and part of speech can point to several valid words. Show the
// shortest distinguishing prefix plus length, without accepting a different
// lemma as evidence that the target was recalled.
let typingPromptIndex = null;
function getTypingPromptClue(word) {
  if (SETTINGS.mode !== "typing") return "";
  const langKey = getCurrentStudyLang() + "|" + CURRENT_LANG;
  const keyFor = w => JSON.stringify([getMeaning(w), normalizePosKey(w.pos || "")]);
  const targetFor = w => buildStudyForm(w).normalize("NFC").trim();
  if (typingPromptIndex?.langKey !== langKey) {
    const groups = new Map();
    for (const w of getAllWords()) {
      const key = keyFor(w);
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key).add(targetFor(w));
    }
    typingPromptIndex = { langKey, groups };
  }
  const group = typingPromptIndex.groups.get(keyFor(word));
  if (!group || group.size < 2) return "";
  const target = targetFor(word);
  const chars = Array.from(target);
  const others = [...group].filter(text => text !== target && Array.from(text).length === chars.length);
  let shown = word.article && target.startsWith(word.article + " ") ? word.article.length + 2 : 1;
  while (shown < chars.length && others.some(text => text.startsWith(chars.slice(0, shown).join("")))) shown++;
  return chars.slice(0, shown).join("") + "·".repeat(Math.max(0, chars.length - shown));
}
