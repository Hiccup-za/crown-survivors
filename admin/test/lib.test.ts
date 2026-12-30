import assert from "node:assert/strict";
import { test } from "node:test";
import { change, longer, points } from "../src/lib/delta";
import { compact, dur, num, pct } from "../src/lib/format";
import { addDays, previousQuery, rangeQuery, today } from "../src/lib/range";
import { parseHash, playerHash, toHash } from "../src/lib/route";

test("ranges follow the game's day (SAST), and the period before touches without overlapping", () => {
  const late = Date.parse("2026-12-30T22:30:00Z"); // already the 31st in Johannesburg
  assert.equal(today(late), "2026-12-31");
  assert.equal(rangeQuery("7", late), "from=2026-12-25&to=2027-01-01");
  assert.equal(previousQuery("7", late), "from=2026-12-18&to=2026-12-25");
  assert.equal(rangeQuery("24h"), "hours=24");
  assert.equal(previousQuery("24h"), "hours=24&ago=24");
  assert.equal(previousQuery("event"), "from=2026-10-17&to=2026-10-28");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});

test("a change is a percentage, the old number when that was small, and nothing when nothing was counted", () => {
  assert.deepEqual(change(150, 100, num), { text: "+50%", dir: 1 });
  assert.deepEqual(change(80, 100, num), { text: "-20%", dir: -1 });
  assert.deepEqual(change(1000, 1001, num), { text: "no change", dir: 0 });
  assert.deepEqual(change(4, 9, num), { text: "was 9", dir: -1 });
  assert.deepEqual(change(11, 10, num), { text: "+10%", dir: 1 });
  assert.equal(change(5, 0, num), null);
  assert.equal(change(5, undefined, num), null);
  assert.equal(longer(0, 300, dur), null);
  assert.deepEqual(points(0.23, 0.14, 50, 40), { text: "+9 pts", dir: 1 });
  assert.equal(points(0.5, 0.1, 9, 40), null, "too few now");
  assert.equal(points(0.5, 0.1, 40, 9), null, "too few before");
});

test("views and filters survive the trip through the address, and old links still open", () => {
  const r = parseHash(toHash("beta", { range: "30", v: "9f702e15", q: null, day: "" }));
  assert.deepEqual([r.view, r.params.get("range"), r.params.get("v"), r.params.has("q"), r.params.has("day")], ["beta", "30", "9f702e15", false, false]);
  assert.equal(parseHash(toHash("players", { q: "a&b #1" })).params.get("q"), "a&b #1");
  for (const [hash, view] of [["", "live"], ["#beta", "beta"], ["#players", "players"], ["#nope", "live"], ["#player/user/%E0%A4%A", "players"]]) assert.equal(parseHash(hash).view, view, hash);
  const p = parseHash(playerHash({ user_id: "a/b" }));
  assert.deepEqual([p.view, p.kind, p.id], ["profile", "user", "a/b"]);
  assert.equal(parseHash(playerHash({ user_id: null, install_id: "0f" })).kind, "install");
});

test("numbers and times read the same everywhere", () => {
  assert.deepEqual([9999, 10_000, 123_456, 4_600_000].map(compact), ["9,999", "10K", "123K", "4.6M"]);
  assert.deepEqual([0, 0.074, 0.5].map(pct), ["0%", "7.4%", "50%"]);
  assert.deepEqual([0, 59.6, 725].map(dur), ["0s", "1m 00s", "12m 05s"]);
});
