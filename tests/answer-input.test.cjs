const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createAppContext, ROOT } = require("./helpers/app-context.cjs");

function setupInput() {
  const app = createAppContext();
  for (const file of ["features/answer-autosubmit.js", "app/events.js"]) {
    app.run(fs.readFileSync(path.join(ROOT, "www/js", file), "utf8"));
  }
  const events = {};
  const input = app.DOM.answerInput = {
    value: "", isConnected: true,
    addEventListener(type, listener) { events[type] = listener; },
  };
  app.run(`SETTINGS.mode = "copy"; APP_STATE.phase = "QUESTION"; APP_STATE.currentCard = {word:{}};
    DOM.copyGhost = {textContent:"café"};
    let confirmations = 0; function handleConfirm() { confirmations++; }
    document.getElementById = () => null;
    attachEvents();`);
  return { app, input, events, count: () => app.run("confirmations") };
}

test("copy input keeps case and typos, submits composed accents and waits for IME commit", () => {
  const { app, input, events, count } = setupInput();
  input.value = "Café";
  events.input({});
  assert.equal(count(), 0);
  assert.equal(input.value, "Café");
  input.value = "cafe\u0301";
  events.input({});
  assert.equal(count(), 1);
  for (const word of ["한국", "日本"]) {
    app.DOM.copyGhost.textContent = word;
    events.compositionstart();
    input.value = word;
    events.input({ isComposing: true });
    events.compositionend();
    events.keydown({ key: "Enter" });
    events.input({});
    assert.equal(input.value, word);
    app.timers.advance();
    assert.equal(input.value, "");
    events.input({});
  }
  assert.equal(count(), 3);
});

test("typing waits for explicit confirmation and ignores IME Enter", () => {
  const { app, input, events, count } = setupInput();
  app.run('SETTINGS.mode = "typing"');
  input.value = "café";
  events.input({});
  events.keydown({ key: "Enter", keyCode: 229 });
  events.keydown({ key: "Enter", isComposing: true });
  assert.equal(count(), 0);
  events.keydown({ key: "Enter" });
  assert.equal(count(), 1);
});

test("a delayed composition from a replaced question cannot submit another answer", () => {
  const { app, input, events, count } = setupInput();
  events.compositionstart();
  input.value = "café";
  events.compositionend();
  input.isConnected = false;
  app.timers.advance();
  assert.equal(count(), 0);
});
