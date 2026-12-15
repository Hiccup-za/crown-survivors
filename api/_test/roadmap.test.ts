import { test } from "node:test";
import assert from "node:assert/strict";
import { META_MAX } from "../_src/meta.js";
import { allChallenges, challengeSeed, fnv1a } from "../_src/challenges.js";
import { emptySave, mergeSaves, validateSave, type Save } from "../_src/save.js";

test("challenge seeds are stable per UTC period", () => {
  const at = new Date("2026-12-13T12:00:00.000Z");
  const a = challengeSeed("daily", at);
  const b = challengeSeed("daily", at);
  assert.equal(a.id, b.id);
  assert.equal(a.seed, b.seed);
  assert.equal(a.label, b.label);
  assert.equal(allChallenges(at).length, 3);
});

test("challenge seed matches client string format", () => {
  const at = new Date("2026-12-13T12:00:00.000Z");
  const key = at.toISOString().slice(0, 10);
  const seed = fnv1a(`crown-survivors|challenge|daily|${key}`);
  assert.equal(challengeSeed("daily", at).seed, seed);
});

test("meta slotW and slotP caps at 4", () => {
  assert.equal(META_MAX.slotW, 4);
  assert.equal(META_MAX.slotP, 4);
  const v = validateSave({ ...emptySave(), meta: { slotW: 4, slotP: 2, might: 1 } });
  assert.equal(v.ok, true);
  if (v.ok) {
    assert.equal(v.value.meta.slotW, 4);
    assert.equal(v.value.meta.slotP, 2);
  }
});

test("save merge picks roadmap-like fields from device", () => {
  const base = emptySave();
  const cloud: Save = {
    ...base,
    roadmap: { blessings: { might: true }, cosmetics: { trail: "default" }, forge: { mastery: 0 }, challenges: { claimed: {} }, endless: { best: 100 } },
  };
  const device: Save = {
    ...base,
    roadmap: { blessings: { might: false, armor: true }, cosmetics: { trail: "trail2" }, forge: { mastery: 2 }, challenges: { claimed: {} }, endless: { best: 200, bestK: 5 } },
  };
  const m = mergeSaves(cloud, device, cloud);
  assert.equal(m.roadmap?.blessings?.armor, true);
  assert.equal(m.roadmap?.cosmetics?.trail, "trail2");
  assert.equal(m.roadmap?.forge?.mastery, 2);
  assert.equal(m.roadmap?.endless?.best, 200);
});