const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createAppContext, ROOT } = require("./helpers/app-context.cjs");

test("copy input keeps case and typos, submits composed accents and waits for IME commit", () => {
  const app = createAppContext();
  app.run(fs.readFileSync(path.join(ROOT, "www/js/features/answer-autosubmit.js"), "utf8"));
  app.run(`SETTINGS.mode = "copy"; APP_STATE.phase = "QUESTION"; APP_STATE.currentCard = {word:{}};
    DOM.copyGhost = {textContent:"café"}; DOM.answerInput = {value:"Café"};
    let confirmations = 0; function handleConfirm() { confirmations++; }`);
  assert.equal(app.run("checkAnswerInputAutoSubmit()"), false);
  assert.equal(app.DOM.answerInput.value, "Café");
  app.DOM.answerInput.value = "cafe\u0301";
  assert.equal(app.run("checkAnswerInputAutoSubmit()"), true);
  for (const word of ["한국", "日本"]) {
    app.DOM.copyGhost.textContent = word;
    app.DOM.answerInput.value = word;
    app.run("ANSWER_INPUT_COMPOSING = true; finishAnswerComposition()");
    assert.equal(app.run("checkAnswerInputAutoSubmit()"), false);
    app.timers.advance();
    assert.equal(app.DOM.answerInput.value, "");
    assert.equal(app.run("checkAnswerInputAutoSubmit()"), false);
  }
  assert.equal(app.run("confirmations"), 3);
});
