// Level-up pacing in the real beta script: owed picks, Glory, chests, formations and returning bosses (docs/pacing.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { openBeta } from "./beta-game.js";

const play = (setup = "", mode = "classic") => {
  const run = openBeta();
  run(`S.tut=true;runMode='${mode}';startRun();scene='play';G.god=true;update(1/30);${setup}`);
  return run;
};
// every slot full, every item maxed and evolved, and nothing that can fuse
const DONE = `G.w={};for(const k of ['bolt','orb','aura','lance'])G.w[k]=8,G.evo[k]=1;for(const k of ['tome','magnet','area','armor'])G.ps[k]=8;`;
// plays 2 seconds, taking the first card of every screen, and returns how many screens opened
const screens = "(()=>{let n=0;for(let i=0;i<60;i++){if(G.choice){n++;choose(G.choice.cards[0])}update(1/30)}return n})()";

test("every owed pick opens a screen", () => {
  for (const n of [1, 2, 3, 4]) assert.equal(play(`G.queue=${n};`)(screens), n);
  assert.equal(play("chest(3);")(screens), 3, "a x3 chest");
});

test("endless upgrades are only offered once the build is done", () => {
  const kinds = (setup: string) => new Set<string>(JSON.parse(play(setup)("JSON.stringify([...Array(60)].flatMap(()=>cards().map(c=>c.kind)))")));
  assert.ok(!kinds(DONE + "G.ps.armor=7;").has("i"), "one passive level left");
  assert.ok(kinds(DONE).has("i"), "nothing left");
});

test("with the build done, XP gives Glory and opens no screen", () => {
  const run = play(DONE);
  const [lvl, dmg, hp] = JSON.parse(run("JSON.stringify([G.lvl,st().dmg,G.p.mhp])"));
  run("gainXp(gloryNeed(0)+gloryNeed(1))");
  assert.equal(run(screens), 0);
  assert.equal(run("G.glory"), 2);
  assert.equal(run("G.lvl"), lvl);
  assert.ok(run("st().dmg") > dmg && run("G.p.mhp") > hp);
  run("G.slotW=5;gainXp(need(G.lvl))");
  assert.equal(run(screens), 1, "a new slot brings level-ups back");
});

test("with the build done, a chest is one screen whose card stacks", () => {
  const run = play(DONE + "Math.random=()=>.5;chest(3);"); // .5: no bonus slot from the chest
  assert.equal(run("G.queue"), 0);
  assert.ok(run("G.choice.cards.filter(c=>c.kind==='i').length") >= 2, "at most one bonus card");
  run("choose({k:'dmg',kind:'i',m:G.choice.m})");
  assert.equal(run("G.inf.dmg"), 3 * run("PACE.stack"));
});

test("enemy formations are normal enemies, not elites that each drop a chest", () => {
  const run = play("G.t=300;G.bossI=2;G.eliteT=1e9;G.spawnAcc=0;Math.random=(r=>()=>r()*.05)(Math.random);"); // every spawn roll picks a formation or a pack
  run("for(let i=0;i<60;i++)update(1/30)");
  assert.ok(run("G.formBanner") > 0, "a formation spawned");
  assert.equal(run("G.en.filter(e=>e.elite).length"), 0);
});

test("after the last boss, the next cycle's bosses arrive on schedule, tougher than before", () => {
  for (const mode of ["endless", "challenge"]) {
    const run = play("G.t=900;G.bossI=5;G.eliteT=1e9;spawnBoss(LASTB);killEnemy(G.boss);", mode);
    run("G.en=[];for(let i=0;i<60;i++){G.choice=null;G.queue=0;update(1/30)}");
    assert.equal(run("G.boss"), null, `${mode}: no boss straight away`);
    assert.ok(run("bossIn()") > 100, `${mode}: the countdown starts again, so the challenge goal shows`);
    run("G.t=900+BOSS[0].t;G.choice=null;G.queue=0;update(1/30)");
    assert.equal(run("G.boss.bi"), 0, `${mode}: first boss after its usual wait`);
    assert.ok(run("G.boss.mhp") > run("BOSS[0].hp"));
  }
});
