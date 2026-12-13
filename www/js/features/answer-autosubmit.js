// Auto-submit support for copy/cram answer inputs, including IME cleanup.

function normalizeCopyAnswer(text) {
  return (text || "").trim().normalize("NFC");
}

// Composition belongs to the field. Replacing a pilot question must not let
// the previous field's delayed WebView event confirm the next answer.
function bindAnswerInput(input, { getTarget, onAutoSubmit, onEnter }) {
  let composing = false;
  let timer = null;

  function checkAnswer() {
    if (composing || input.isConnected === false) return;
    const typed = normalizeCopyAnswer(input.value);
    if (typed && typed === normalizeCopyAnswer(getTarget())) onAutoSubmit();
  }

  input.addEventListener("input", event => {
    if (!event.isComposing) checkAnswer();
  });
  input.addEventListener("compositionstart", () => {
    clearTimeout(timer);
    composing = true;
  });
  input.addEventListener("compositionend", () => {
    // The final input event can arrive after compositionend in a WebView.
    clearTimeout(timer);
    timer = setTimeout(() => {
      composing = false;
      checkAnswer();
    }, 0);
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing && !composing && event.keyCode !== 229) {
      onEnter();
    }
  });
}

function getAutoSubmitTargetText() {
  if (APP_STATE.phase !== "QUESTION") return "";
  if (APP_STATE.courseRun) return APP_STATE.courseRun.target;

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
