// Auto-submit support for copy/cram answer inputs, including IME cleanup.

let ANSWER_INPUT_COMPOSING = false;
let answerCompositionTimer = null;

function normalizeCopyAnswer(text) {
  return (text || "").trim().normalize("NFC");
}

function finishAnswerComposition() {
  // The final input event can arrive after compositionend in a WebView.
  clearTimeout(answerCompositionTimer);
  answerCompositionTimer = setTimeout(() => {
    answerCompositionTimer = null;
    ANSWER_INPUT_COMPOSING = false;
    checkAnswerInputAutoSubmit();
  }, 0);
}

function getAutoSubmitTargetText() {
  if (APP_STATE.phase !== "QUESTION") return "";

  if (TRAINING_MODE_ACTIVE && TRAINING_MODE_KIND === "cram") {
    const word = (TRAINING_CRAM_WORDS || [])[TRAINING_CRAM_INDEX];
    return (word ? buildStudyForm(word) : "").trim();
  }

  if (SETTINGS.mode === "copy") {
    const item = APP_STATE.currentCard;
    if (!item || !item.word) return "";
    if (DOM.copyGhost && DOM.copyGhost.textContent) {
      return DOM.copyGhost.textContent.trim();
    }
    return (buildStudyForm(item.word) || "").trim();
  }

  return "";
}

function checkAnswerInputAutoSubmit() {
  if (!DOM.answerInput || APP_STATE.phase !== "QUESTION") return false;

  if (ANSWER_INPUT_COMPOSING) return false;

  const isCram =
    TRAINING_MODE_ACTIVE &&
    TRAINING_MODE_KIND === "cram";
  const isCopy = !isCram && SETTINGS.mode === "copy";
  if (!isCram && !isCopy) return false;

  const typed = normalizeCopyAnswer(DOM.answerInput.value);
  if (!typed || typed !== normalizeCopyAnswer(getAutoSubmitTargetText())) return false;
  handleConfirm();
  DOM.answerInput.value = "";
  return true;
}
