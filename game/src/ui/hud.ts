// DOM HUD and screens (title, draft, pause, game over). Reads the sim; actions go back through callbacks.
import type { Content } from "../content/schema.ts";
import { type Card, F_ALIVE, type Sim } from "../sim/state.ts";
import { xpNeed } from "../sim/stats.ts";

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export class Hud {
  private readonly root = $("#hud");
  private readonly screen = $("#screen");
  private bannerT = 0;
  private lastBuild = "";

  show(on: boolean): void { this.root.hidden = !on; }

  banner(text: string, color: string): void {
    const b = $(".banner", this.root);
    b.textContent = text;
    b.style.color = color;
    b.classList.add("show");
    this.bannerT = 2.4;
  }

  update(sim: Sim, dt: number): void {
    const c = sim.c, p = sim.player;
    $(".hpfill", this.root).style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
    $(".hptext", this.root).textContent = `${Math.ceil(Math.max(0, p.hp))}/${Math.round(p.maxHp)}`;
    $(".xpfill", this.root).style.width = `${Math.min(100, (sim.xp / xpNeed(c, sim.level)) * 100)}%`;
    $(".lvl", this.root).textContent = `LV ${sim.level}`;
    $(".timer", this.root).textContent = fmtTime(sim.t);
    $(".kills", this.root).textContent = String(sim.kills);
    $(".gold", this.root).textContent = String(sim.gold);
    const bb = $(".bossbar", this.root);
    const b = sim.boss;
    if (b && sim.en.flags[b.e] & F_ALIVE) {
      bb.hidden = false;
      $(".bossname", bb).textContent = c.bosses[b.id].name.toUpperCase();
      $(".bossfill", bb).style.width = `${Math.max(0, (sim.en.hp[b.e] / sim.en.maxHp[b.e]) * 100)}%`;
    } else bb.hidden = true;
    const sig = JSON.stringify([sim.weapons, sim.passives, sim.evolved, sim.slots]);
    if (sig !== this.lastBuild) {
      this.lastBuild = sig;
      const slot = (color: string, lv: number, evo: boolean) => `<div class="slot${evo ? " evo" : ""}" style="background:${color}">${evo ? "★" : lv}</div>`;
      const empty = (n: number) => '<div class="slot empty"></div>'.repeat(Math.max(0, n));
      const ws = Object.entries(sim.weapons).map(([k, lv]) => slot(c.weapons[k].color, lv, !!sim.evolved[k])).join("");
      const ps = Object.entries(sim.passives).map(([k, lv]) => slot(c.passives[k].color, lv, false)).join("");
      $(".build", this.root).innerHTML =
        `<div class="row">${ws}${empty(sim.slots.weapons - Object.keys(sim.weapons).length)}</div>` +
        `<div class="row">${ps}${empty(sim.slots.passives - Object.keys(sim.passives).length)}</div>`;
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) $(".banner", this.root).classList.remove("show");
    }
  }

  clear(): void { this.screen.innerHTML = ""; }

  title(c: Content, selected: string, best: { time: number; runs: number; wins: number }, opts: { sound: boolean; shake: boolean }, info: string, on: {
    play: (hero: string) => void; select: (hero: string) => void; toggle: (k: "sound" | "shake", v: boolean) => void; studio?: () => void;
  }): void {
    const heroes = Object.entries(c.heroes).map(([k, h]) => `
      <button class="hero${k === selected ? " sel" : ""}" data-hero="${k}">
        <span class="sw" style="background:${h.color}"></span>
        <b>${esc(h.name)}</b>
        <small>${esc(h.desc)}</small>
        <small>HP ${h.maxHp} · Speed ×${h.moveSpeed} · <span class="perk">${esc(h.perk)}</span></small>
      </button>`).join("");
    this.screen.innerHTML = `
      <div class="panel title">
        <h1>CROWN SURVIVORS</h1>
        <div class="sub">3D · CLASSIC</div>
        <div class="heroes">${heroes}</div>
        <div class="row-btns">
          <button class="btn" data-act="play">PLAY</button>
          ${on.studio ? '<button class="btn ghost" data-act="studio">Balance Studio</button>' : ""}
        </div>
        <div class="opts">
          <label><input type="checkbox" data-opt="sound" ${opts.sound ? "checked" : ""}/> Sound</label>
          <label><input type="checkbox" data-opt="shake" ${opts.shake ? "checked" : ""}/> Screen shake</label>
        </div>
        <div class="meta-line">Best ${fmtTime(best.time)} · ${best.runs} runs · ${best.wins} wins<br/>WASD / arrows, or hold the mouse, or drag on touch · P pauses · ${esc(info)}</div>
      </div>`;
    this.screen.querySelectorAll<HTMLButtonElement>(".hero").forEach((b) => (b.onclick = () => on.select(b.dataset.hero!)));
    $<HTMLButtonElement>('[data-act="play"]', this.screen).onclick = () => on.play(selected);
    const st = this.screen.querySelector<HTMLButtonElement>('[data-act="studio"]');
    if (st && on.studio) st.onclick = on.studio;
    this.screen.querySelectorAll<HTMLInputElement>("[data-opt]").forEach((i) => (i.onchange = () => on.toggle(i.dataset.opt as "sound" | "shake", i.checked)));
  }

  draft(sim: Sim, on: { pick: (i: number) => void; reroll: () => void }): void {
    const c = sim.c;
    const info = (card: Card) => {
      switch (card.kind) {
        case "weapon": {
          const w = c.weapons[card.id];
          return { tag: card.level === 1 ? "NEW WEAPON" : "WEAPON", name: w.name, d: card.level === 1 ? `NEW! ${w.desc}` : w.upgradeNotes?.[card.level - 1] || "Upgrade", color: w.color, lv: card.level, max: w.levels.length };
        }
        case "evolve": {
          const w = c.weapons[card.id];
          return { tag: "★ EVOLUTION ★", name: w.evolvedName, d: `${w.name} + ${c.passives[w.evolvesWith].name}: massive power spike`, color: "#ffd23f", lv: 0, max: 0 };
        }
        case "passive": {
          const ps = c.passives[card.id];
          const evo = Object.entries(c.weapons).find(([k, w]) => w.evolvesWith === card.id && sim.weapons[k]);
          return { tag: card.level === 1 ? "NEW PASSIVE" : "PASSIVE", name: ps.name, d: ps.desc + (evo ? ` · evolves ${evo[1].name}` : ""), color: ps.color, lv: card.level, max: ps.maxLevel };
        }
        case "endless": {
          const e = c.endless[card.id];
          return { tag: "∞ ENDLESS · BUILD MAXED", name: `${e.name} ×${card.level}`, d: e.desc + (card.level > e.softCap ? " (half: past soft cap)" : ""), color: "#ffd23f", lv: 0, max: 0 };
        }
        case "gold": return { tag: "BONUS", name: "Coin Sack", d: `+${c.player.draft.coinSackGold} gold`, color: "#ffd23f", lv: 0, max: 0 };
        case "heal": return { tag: "BONUS", name: "Royal Feast", d: `Heal ${Math.round(c.player.draft.feastHeal * 100)}% HP`, color: "#e8473a", lv: 0, max: 0 };
      }
    };
    const cards = sim.draft!.cards.map((card, i) => {
      const f = info(card);
      const pips = f.max ? `<div class="pips">${Array.from({ length: f.max }, (_, k) => `<i class="${k < f.lv ? "on" : ""}"></i>`).join("")}</div>` : "";
      return `<button class="card${card.kind === "evolve" ? " evolve" : ""}" data-i="${i}">
        <span class="ic" style="background:${f.color}"></span><span class="tag">${f.tag}</span><b>${esc(f.name)}</b>
        <div class="d">${esc(f.d)}</div>${pips}<span class="key">${i + 1}</span></button>`;
    }).join("");
    this.screen.innerHTML = `<div class="panel draft"><h2>${sim.draft!.source === "chest" ? "TREASURE!" : "LEVEL UP!"}</h2><div class="cards">${cards}</div>
      <div class="row-btns">${sim.rerolls > 0 ? `<button class="btn ghost" data-act="reroll">Reroll (${sim.rerolls}) · R</button>` : ""}</div></div>`;
    this.screen.querySelectorAll<HTMLButtonElement>(".card").forEach((b) => (b.onclick = () => on.pick(Number(b.dataset.i))));
    const rr = this.screen.querySelector<HTMLButtonElement>('[data-act="reroll"]');
    if (rr) rr.onclick = on.reroll;
    this.screen.querySelector<HTMLButtonElement>(".card")?.focus({ preventScroll: true });
  }

  pause(info: string, on: { resume: () => void; quit: () => void }): void {
    this.screen.innerHTML = `<div class="panel title"><h1 style="font-size:48px">PAUSED</h1>
      <div class="row-btns"><button class="btn" data-act="resume">RESUME</button><button class="btn ghost" data-act="quit">Quit run</button></div>
      <div class="meta-line">${esc(info)}</div></div>`;
    $<HTMLButtonElement>('[data-act="resume"]', this.screen).onclick = on.resume;
    $<HTMLButtonElement>('[data-act="quit"]', this.screen).onclick = on.quit;
  }

  gameOver(sim: Sim, info: string, on: { again: () => void; title: () => void }): void {
    const o = sim.over!, c = sim.c;
    const total = Object.values(sim.log.damageBy).reduce((a, b) => a + b, 0) || 1;
    const rows = Object.entries(sim.log.damageBy).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
      `<tr><td>${esc(sim.evolved[k] ? c.weapons[k]?.evolvedName ?? k : c.weapons[k]?.name ?? k)}</td><td style="width:45%"><div class="bar" style="width:${(v / total) * 100}%"></div></td><td>${Math.round((v / total) * 100)}%</td></tr>`).join("");
    const cause = o.cause ? ({ horde: "the horde", elite: "an elite", boss: "a boss", shot: "a projectile", hazard: "a hazard" } as const)[o.cause] : "";
    this.screen.innerHTML = `<div class="panel over">
      <h2 class="${o.win ? "win" : "lose"}">${o.win ? "VICTORY!" : "DEFEATED"}</h2>
      <div class="meta-line">${o.win ? "The Storm Sovereign falls." : `Felled by ${cause}.`}</div>
      <div class="stats">
        <div class="stat"><span>Time</span><b>${fmtTime(o.time)}</b></div>
        <div class="stat"><span>Level</span><b>${o.level}</b></div>
        <div class="stat"><span>Kills</span><b>${o.kills}</b></div>
        <div class="stat"><span>Bosses</span><b>${o.bosses}</b></div>
        <div class="stat"><span>Gold</span><b>${o.gold}</b></div>
      </div>
      <table class="dmgtable">${rows}</table>
      <div class="row-btns"><button class="btn" data-act="again">PLAY AGAIN</button><button class="btn ghost" data-act="title">Title</button></div>
      <div class="meta-line">${esc(info)}</div></div>`;
    $<HTMLButtonElement>('[data-act="again"]', this.screen).onclick = on.again;
    $<HTMLButtonElement>('[data-act="title"]', this.screen).onclick = on.title;
  }

  toast(text: string): void {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }
}
