// The game files are the source of these names: a new hero, item, enemy or upgrade there must get its name here too.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BETA_UPGRADES, CAUSES, HEROES, ITEMS, LIVE_UPGRADES } from "../src/lib/names";

const file = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const beta = file("beta/index.html"), live = file("public/index.html");

/** The source of `const NAME=...`, from its opening bracket to the matching one. */
function literal(src: string, name: string): string {
  const at = src.search(new RegExp(`(const |let |,)${name}=[[{]`));
  assert.notEqual(at, -1, `${name} is no longer in the game file; update this test`);
  const from = src.indexOf("=", at) + 1;
  let depth = 0, quote = "";
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; }
    else if ("'\"`".includes(c)) quote = c;
    else if ("[{(".includes(c)) depth++;
    else if ("]})".includes(c) && !--depth) return src.slice(from, i + 1);
  }
  throw new Error(`${name} never closes`);
}
/** {bolt:{n:'Scepter Bolt',e:'Royal Barrage'}} -> {bolt: "Scepter Bolt"} for field n */
const field = (src: string, f: string) => Object.fromEntries([...src.matchAll(new RegExp(`(\\w+):\\{(?:[^{}]*?,)?${f}:'((?:[^'\\\\]|\\\\.)*)'`, "g"))].map((m) => [m[1], m[2]]));
const upgrades = (src: string) => [...literal(src, "META").matchAll(/\['(\w+)','([^']+)','[^']*',\d+,(\d+)/g)].map((m) => [m[1], m[2], Number(m[3])]);
const heroes = (src: string) => [...literal(src, "CH").matchAll(/\{n:'([^']+)'/g)].map((m) => m[1]);

test("shop upgrades have the names and top levels of the live game and the beta", () => {
  assert.deepEqual(LIVE_UPGRADES, upgrades(live));
  assert.deepEqual(BETA_UPGRADES, upgrades(beta));
});
test("heroes are in the order saves refer to them by", () => {
  assert.deepEqual(HEROES, heroes(live));
  assert.deepEqual(HEROES, heroes(beta));
});
test("every beta weapon, evolution, passive and mythic is named", () => {
  const weapons = literal(beta, "WP");
  assert.deepEqual(ITEMS, { w: field(weapons, "n"), ps: field(literal(beta, "PS"), "n"), evo: field(weapons, "e"), mythic: field(literal(beta, "MYTHIC"), "n") });
});
test("everything that can end a beta run is named", () => {
  const enemies = Object.fromEntries([...literal(beta, "ENAME").matchAll(/(\w+):'([^']+)'/g)].map((m) => [m[1], m[2]]));
  for (const [id, name] of Object.entries(enemies)) assert.equal(CAUSES[id], name, id);
  [...literal(beta, "BOSS").matchAll(/n:'([^']+)'/g)].forEach((m, i) => assert.equal(CAUSES[`boss${i}`]?.toUpperCase(), m[1]));
});
