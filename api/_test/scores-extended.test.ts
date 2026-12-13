import { test } from "node:test";
import assert from "node:assert/strict";
import { validateScore } from "../_src/scores.js";

test("validateScore allows long endless runs", () => {
  const v = validateScore({
    hero: "king-cube",
    curse: 0,
    won: false,
    time_s: 5000,
    kills: 100,
    bosses: 0,
    mode: "endless",
  });
  assert.equal(v.ok, true);
});

test("validateScore allows high boss counts in endless mode", () => {
  const v = validateScore({
    hero: "king-cube",
    curse: 0,
    won: false,
    time_s: 900,
    kills: 500,
    bosses: 8,
    mode: "endless",
  });
  assert.equal(v.ok, true);
});

test("validateScore still caps classic wins at 1200s", () => {
  const v = validateScore({
    hero: "king-cube",
    curse: 0,
    won: true,
    time_s: 1300,
    kills: 100,
    bosses: 5,
    mode: "classic",
  });
  assert.equal(v.ok, false);
});