const test = require("node:test");
const assert = require("node:assert/strict");
const { createAppContext } = require("./helpers/app-context.cjs");

for (const [tz, times] of [
  ["Asia/Seoul", ["2026-03-07T14:59Z", "2026-03-07T15:01Z", "2026-03-08T00:01Z"]],
  ["America/New_York", ["2026-03-08T04:59Z", "2026-03-08T05:01Z", "2026-03-08T07:01Z"]],
]) {
  test(tz + " summary rolls over at local midnight and survives later clock changes", () => {
    const original = process.env.TZ;
    process.env.TZ = tz;
    try {
      const app = createAppContext();
      let instant;
      app.context.Date = class extends Date {
        constructor(...args) { super(...(args.length ? args : [instant])); }
        static now() { return instant; }
      };
      instant = Date.parse(times[0]);
      app.run('loadSettings(); saveDailySummary({...getDailySummary(), total:3})');
      instant = Date.parse(times[1]);
      assert.equal(app.run("getDailySummary().total"), 0);
      app.run("saveDailySummary({...getDailySummary(), total:1})");
      instant = Date.parse(times[2]);
      assert.equal(app.run("getDailySummary().total"), 1);
      app.run('safeSet(STORAGE_KEYS.DAILY_SUMMARY, JSON.stringify({de:{day:Math.floor(Date.UTC(2026,2,8)/86400000), total:5}}))');
      assert.equal(app.run("getDailySummary().total"), 5);
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
}

test("legacy due-day is unknown, a recorded study event supplies epoch milliseconds", () => {
  const app = createAppContext();
  app.run(`loadSettings(); safeSet(STORAGE_KEYS.STATS, JSON.stringify({de:{totalReviewed:2,lastStudiedAt:20015}}));
    saveWordState({id:"x",level:1,lastReviewed:20000,nextDue:20015,isNew:false});`);
  assert.equal(app.run('mapLocalLanguageStatsRows("u")[0].last_studied_at'), 0);
  app.run('saveStats(getStats())');
  assert.ok(app.run('mapLocalLanguageStatsRows("u")[0].last_studied_at') >= Date.now() - 1000);
  assert.equal(app.run('mapLocalWordProgressRows("u")[0].next_due'), 20015);
});
