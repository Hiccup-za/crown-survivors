// Level-up drafts: weighted offers from the build in progress, evolutions forced to the front,
// endless upgrades and bonus cards once the build is full.
import type { Card, Sim } from "./state.ts";
import { refreshStats } from "./stats.ts";

const PREFIX = { weapon: "w", passive: "p", evolve: "v", endless: "i", gold: "g", heal: "h" } as const;
/** Stable item key used in logs and telemetry: w:bolt, p:tome, v:bolt (evolution), i:dmg (endless). */
export const cardKey = (c: Card) => `${PREFIX[c.kind]}:${c.id}`;

export function buildCards(sim: Sim): Card[] {
  const c = sim.c, w = c.player.draft.weights, rng = sim.rng;
  const out: { card: Card; w: number }[] = [];
  const owned = Object.keys(sim.weapons), ownedP = Object.keys(sim.passives);
  for (const k of owned) {
    if (sim.evolved[k]) continue;
    const def = c.weapons[k];
    if (sim.weapons[k] < def.levels.length) out.push({ card: { kind: "weapon", id: k, level: sim.weapons[k] + 1 }, w: w.weaponUpgrade });
    else if (sim.passives[def.evolvesWith]) out.push({ card: { kind: "evolve", id: k, level: def.levels.length + 1 }, w: 100 });
  }
  if (owned.length < sim.slots.weapons)
    for (const k of Object.keys(c.weapons)) if (!sim.weapons[k]) out.push({ card: { kind: "weapon", id: k, level: 1 }, w: w.newWeapon });
  for (const k of ownedP) if (sim.passives[k] < c.passives[k].maxLevel) out.push({ card: { kind: "passive", id: k, level: sim.passives[k] + 1 }, w: w.passiveUpgrade });
  if (ownedP.length < sim.slots.passives)
    for (const k of Object.keys(c.passives)) if (!sim.passives[k]) out.push({ card: { kind: "passive", id: k, level: 1 }, w: w.newPassive });

  const n = Math.max(1, Math.round(sim.stats.choices));
  const pick: Card[] = [];
  const evo = out.find((o) => o.card.kind === "evolve");
  if (evo) pick.push(evo.card);
  let pool = out.filter((o) => o.card.kind !== "evolve");
  while (pick.length < n && pool.length) {
    let s = 0;
    for (const o of pool) s += o.w;
    let r = rng.next() * s;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r < 0) { idx = i; break; }
    }
    pick.push(pool[idx].card);
    pool = pool.filter((_, i) => i !== idx);
  }
  if (pick.length < n) {
    // Build is full: endless upgrades plus Coin Sack / Royal Feast (Feast weighted by missing HP).
    const d = c.player.draft, hpf = sim.player.hp / sim.player.maxHp;
    const feastW = hpf < 0.3 ? d.feastWeight.below30 : hpf < 0.6 ? d.feastWeight.below60 : d.feastWeight.otherwise;
    let mix: { card: Card; w: number }[] = Object.keys(c.endless).map((k) => ({
      card: { kind: "endless" as const, id: k, level: (sim.endless[k] ?? 0) + 1 },
      w: (sim.endless[k] ?? 0) >= c.endless[k].softCap ? 0.35 : 1,
    }));
    const bonus = [{ card: { kind: "gold" as const, id: "gold", level: 0 }, w: d.coinSackWeight }, { card: { kind: "heal" as const, id: "heal", level: 0 }, w: feastW }];
    const draw = (list: { card: Card; w: number }[]) => {
      let s = 0;
      for (const q of list) s += q.w;
      let r = rng.next() * s;
      for (const q of list) { r -= q.w; if (r < 0) return q; }
      return list[list.length - 1];
    };
    if (rng.chance(d.bonusChance)) pick.push(draw(bonus).card);
    mix = mix.concat(bonus.filter((b) => !pick.some((p) => p.kind === b.card.kind)));
    while (pick.length < n && mix.length) {
      const q = draw(mix);
      pick.push(q.card);
      mix = mix.filter((m) => m !== q);
    }
  }
  for (const p of pick) sim.log.offers[cardKey(p)] = (sim.log.offers[cardKey(p)] ?? 0) + 1;
  return pick;
}

export function openDraft(sim: Sim, source: "level" | "chest"): void {
  sim.draft = { cards: buildCards(sim), source };
}

export function reroll(sim: Sim): boolean {
  if (!sim.draft || sim.rerolls <= 0) return false;
  sim.rerolls--;
  sim.draft.cards = buildCards(sim);
  return true;
}

export function choose(sim: Sim, index: number): boolean {
  const d = sim.draft;
  if (!d || index < 0 || index >= d.cards.length) return false;
  const card = d.cards[index], c = sim.c, p = sim.player;
  sim.log.picks[cardKey(card)] = (sim.log.picks[cardKey(card)] ?? 0) + 1;
  const hpBefore = p.hp;
  let heal: number | undefined;
  switch (card.kind) {
    case "weapon": sim.weapons[card.id] = card.level; break;
    case "evolve":
      sim.evolved[card.id] = 1;
      sim.events.push({ t: "evolve", weapon: card.id }, { t: "banner", text: `EVOLVED: ${c.weapons[card.id].evolvedName.toUpperCase()}!`, color: "#ffd23f" });
      break;
    case "passive": sim.passives[card.id] = card.level; heal = c.passives[card.id].healOnPick; break;
    case "endless": sim.endless[card.id] = card.level; heal = c.endless[card.id].healOnPick; break;
    case "gold": sim.gold += c.player.draft.coinSackGold; break;
    case "heal": p.hp = Math.min(p.maxHp, p.hp + p.maxHp * c.player.draft.feastHeal); break;
  }
  refreshStats(sim);
  if (heal !== undefined) p.hp = Math.min(p.maxHp, hpBefore + heal);
  sim.draft = null;
  return true;
}
