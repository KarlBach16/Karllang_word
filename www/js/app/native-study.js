// Native study-ready screen delegates all state changes to the existing DOM.

let NATIVE_STUDY_LISTENER_READY = false;
let NATIVE_STUDY_OBSERVER = null;

function getNativeStudyButtonState(button) {
  if (!button) return { disabled: false, loading: false };
  const loading =
    button.getAttribute("aria-busy") === "true" ||
    button.classList.contains("loading") ||
    button.classList.contains("is-loading");
  return {
    disabled: button.disabled === true,
    loading,
  };
}

function getNativeStudySelect(select) {
  if (!select) return { value: "", options: [] };
  return {
    value: select.value || "",
    options: Array.from(select.options).map((option) => ({
      value: option.value,
      label: option.textContent?.trim() || option.value,
    })),
  };
}

function getNativeStudyControlLabel(select, fallback = "") {
  return (
    select?.closest(".control-group")?.querySelector("label")?.textContent?.trim() ||
    fallback
  );
}

function getNativeStudySummaryRows() {
  if (!DOM.endStatsArea) return [];

  return Array.from(DOM.endStatsArea.querySelectorAll(".end-line"))
    .filter((line) => getComputedStyle(line).display !== "none")
    .map((line) => {
      const value = line.querySelector(".end-line-value");
      let tone = "default";
      if (value?.classList.contains("end-value-hard")) tone = "hard";
      else if (value?.classList.contains("end-value-normal")) tone = "normal";
      else if (value?.classList.contains("end-value-easy")) tone = "easy";

      return {
        label: line.querySelector(".end-line-label")?.textContent?.trim() || "",
        value: value?.textContent?.trim() || "",
        tone,
      };
    })
    .filter((row) => row.label || row.value);
}

function getNativeStudyFinishedPayload() {
  const finished =
    APP_STATE.currentView === "study" &&
    APP_STATE.phase === "FINISHED" &&
    !TRAINING_MODE_ACTIVE;

  if (!finished) return { finished: false };

  const wrongWords = DOM.endWrongWordsList
    ? Array.from(DOM.endWrongWordsList.querySelectorAll("li"))
        .map((item) => ({
          text: item.textContent?.trim() || "",
          tone: item.classList.contains("end-word-more") ? "more" : "default",
        }))
        .filter((item) => item.text)
    : [];

  return {
    finished: true,
    title:
      DOM.endTitle?.querySelector(".end-title-text")?.textContent?.trim() ||
      DOM.endTitle?.textContent?.trim() ||
      "",
    summaryTitle: DOM.endSummaryTitle?.textContent?.trim() || "",
    summaryRows: getNativeStudySummaryRows(),
    wrongTitle: DOM.endWrongWordsTitle?.textContent?.trim() || "",
    wrongWords,
    restartLabel: DOM.restartBtn?.textContent?.trim() || "",
    practiceLabel: DOM.trainWrongBtn?.textContent?.trim() || "",
    practiceVisible:
      !!DOM.trainWrongBtn && getComputedStyle(DOM.trainWrongBtn).display !== "none",
    shareLabel: DOM.endShareOpenBtn?.textContent?.trim() || "",
  };
}

function getNativeStudyPayload() {
  const startState = getNativeStudyButtonState(DOM.mainBtn);
  const course = APP_STATE.currentView === "study" ? APP_STATE.coursePanels : null;
  return {
    ready:
      APP_STATE.currentView === "study" &&
      APP_STATE.phase === "READY" &&
      !TRAINING_MODE_ACTIVE,
    ...getNativeStudyFinishedPayload(),
    course,
    feedback: DOM.feedback?.textContent?.trim() || "",
    feedbackTone: DOM.feedback?.textContent?.trim() ? "warning" : "default",
    prompt: DOM.questionDisplay?.textContent?.trim() || "",
    startLabel: DOM.mainBtn?.textContent?.trim() || "",
    startDisabled: startState.disabled || needsDifferentTypingLanguage(),
    startLoading: startState.loading,
    rows: [
      {
        key: "mode",
        title: getNativeStudyControlLabel(DOM.modeSelect, "Mode"),
        option: getNativeStudySelect(DOM.modeSelect),
      },
      {
        key: "goal",
        title: getNativeStudyControlLabel(DOM.goalSelectTyping, "Goal"),
        option: getNativeStudySelect(DOM.goalSelectTyping),
      },
      {
        key: "category",
        title: getNativeStudyControlLabel(DOM.newWordCategorySelect, "Category"),
        option: getNativeStudySelect(DOM.newWordCategorySelect),
      },
      {
        key: "cefr",
        title: getNativeStudyControlLabel(DOM.newWordCefrSelect, "Level"),
        option: getNativeStudySelect(DOM.newWordCefrSelect),
      },
    ],
    newSetLabel: DOM.newWordSetBtn?.textContent?.trim() || "",
  };
}

function dispatchNativeStudyAction(detail = {}) {
  const action = detail.action;
  const value = detail.value;
  if (typeof triggerHaptic === "function") {
    void triggerHaptic("light");
  }
  const change = (select) => {
    if (!select || !value || select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };

  if (action?.startsWith("course_")) return courseAction(action, value);
  if (APP_STATE.courseRun || (APP_STATE.currentView === "study" && APP_STATE.coursePanels?.cards.length)) return;
  if (action === "study_mode") change(DOM.modeSelect);
  else if (action === "study_goal") change(DOM.goalSelectTyping);
  else if (action === "study_category") change(DOM.newWordCategorySelect);
  else if (action === "study_cefr") change(DOM.newWordCefrSelect);
  else if (action === "study_new_set") DOM.newWordSetBtn?.click();
  else if (action === "study_start") DOM.mainBtn?.click();
  else if (action === "study_restart") DOM.restartBtn?.click();
  else if (action === "study_practice_wrong") DOM.trainWrongBtn?.click();
  else if (action === "study_share") DOM.endShareOpenBtn?.click();
  else return;

  scheduleNativeChromeUpdate({ force: true });
}

function initNativeStudyBridge() {
  if (NATIVE_STUDY_LISTENER_READY) return;
  NATIVE_STUDY_LISTENER_READY = true;
  window.addEventListener("karllang:nativeStudyAction", (event) => {
    dispatchNativeStudyAction(event.detail || {});
  });

  if (isNativePlatform()) {
    const plugin = getNativeChromePlugin();
    if (plugin?.addListener) {
      plugin.addListener("studyAction", dispatchNativeStudyAction);
    }
  }

  if (DOM.mainBtn && typeof MutationObserver !== "undefined") {
    NATIVE_STUDY_OBSERVER = new MutationObserver(() => {
      scheduleNativeChromeUpdate({ force: true });
    });
    if (DOM.feedback) NATIVE_STUDY_OBSERVER.observe(DOM.feedback, {
      childList: true, characterData: true, subtree: true,
    });
    NATIVE_STUDY_OBSERVER.observe(DOM.mainBtn, {
      attributes: true,
      attributeFilter: ["disabled", "class", "aria-busy"],
      childList: true,
      characterData: true,
      subtree: true,
    });
  }
}
