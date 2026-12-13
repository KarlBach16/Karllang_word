// Rebuild a portable, offline HTML file from the exact same scripts as the pilot.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const base = path.join(root, "pilot", "de-a1");
const read = file => fs.readFileSync(path.resolve(base, file), "utf8");
const syllabus = vm.runInNewContext(read("../../www/js/course/de-a1.js") + "; DE_A1_PILOT");
const ids = new Set(syllabus.units.flatMap(u => u.lessons.flatMap(l => l.items.map(i => i.wordId))));
function inline(file) {
  const script = read(file);
  if (!file.endsWith("words_de_a1.js")) return script;
  const data = vm.runInNewContext(script + "; WORDS_DE_A1").filter(w => ids.has(w.id));
  if (data.length !== ids.size) throw Error("Unresolved curriculum word");
  return "const WORDS_DE_A1 = " + JSON.stringify(data).replaceAll("<", "\\u003c") + ";";
}
const html = read("index.html")
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => "<style>" + read(file) + "</style>")
  .replace(/<script src="([^"]+)"><\/script>/g, (_, file) => "<script>" + inline(file) + "</script>");
const output = path.join(root, "tmp", "KarlLang-de-A1.html");
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, html);
console.log(output);
