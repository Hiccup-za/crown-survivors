import { describe, expect, it } from "vitest";
import { defaultContent, rawDefaults } from "../src/content/index.ts";
import { contentHash, diffPatch, mergePatch, parseContent } from "../src/content/schema.ts";
import { runOnce } from "../src/sim/headless.ts";
import { computeStats, xpNeed } from "../src/sim/stats.ts";
import { newRun, step } from "../src/sim/step.ts";
import { choose } from "../src/sim/draft.ts";

describe("content", () => {
  it("bundled content validates", () => {
    expect(parseContent(rawDefaults).ok).toBe(true);
  });
  it("catches broken references", () => {
    const bad = mergePatch(structuredClone(rawDefaults), { heroes: { "king-cube": { startWeapon: "nope" } } });
    const r = parseContent(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.join()).toContain("heroes.king-cube.startWeapon");
  });
  it("diffPatch + mergePatch round-trip", () => {
    const edited = structuredClone(rawDefaults) as Record<string, any>;
    edited.weapons.bolt.levels[0].damage = 99;
    delete edited.enemies.harpy;
    const patch = diffPatch(rawDefaults, edited);
    expect(contentHash(mergePatch(structuredClone(rawDefaults), patch))).toBe(contentHash(edited));
  });
  it("xp curve matches Classic", () => {
    const classic = (l: number) => Math.round(4 + l * 3.2 + Math.max(0, l - 12) * 3 + Math.max(0, l - 25) * 6);
    for (const l of [1, 5, 12, 13, 25, 30, 60]) expect(xpNeed(defaultContent, l)).toBe(classic(l));
  });
  it("stats stack adds then multiplies", () => {
    const s = computeStats(defaultContent, { hero: "mint-mage", passives: { area: 2, tome: 3 }, endless: {}, meta: {}, curse: 0 });
    expect(s.area).toBeCloseTo((1 + 0.24) * 1.2);
    expect(s.cooldown).toBeCloseTo(0.92 ** 3);
  });
});

describe("sim", () => {
  it("is deterministic for a seed", () => {
    const a = runOnce(defaultContent, { hero: "king-cube", seed: "det", bot: { policy: "greedy" }, maxTime: 200 });
    const b = runOnce(defaultContent, { hero: "king-cube", seed: "det", bot: { policy: "greedy" }, maxTime: 200 });
    expect({ ...a, ms: 0 }).toEqual({ ...b, ms: 0 });
  });
  it("different seeds give different runs", () => {
    const a = runOnce(defaultContent, { hero: "king-cube", seed: 1, bot: { policy: "greedy" }, maxTime: 120 });
    const b = runOnce(defaultContent, { hero: "king-cube", seed: 2, bot: { policy: "greedy" }, maxTime: 120 });
    expect(a.kills === b.kills && a.time === b.time).toBe(false);
  });
  it("standing still with god mode spawns the first boss at its time", () => {
    const sim = newRun(defaultContent, { hero: "ruby-knight", seed: 5 });
    sim.godMode = true;
    while (sim.t < 121) {
      if (sim.draft) choose(sim, 0);
      step(sim, { mx: 0, my: 0 });
    }
    expect(sim.boss?.id ?? Object.keys(sim.log.bossAt)[0]).toBe("blob-king");
  });
  it("every hero's start weapon deals damage", () => {
    for (const hero of Object.keys(defaultContent.heroes)) {
      const r = runOnce(defaultContent, { hero, seed: "w", bot: { policy: "greedy" }, maxTime: 30 });
      const w = defaultContent.heroes[hero].startWeapon;
      expect(r.damageBy[w] ?? 0, hero).toBeGreaterThan(0);
    }
  });
});
