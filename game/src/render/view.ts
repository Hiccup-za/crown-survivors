// Three.js view of the sim. Reads sim state each frame (interpolated between ticks) and never writes to it.
// Every repeated thing (enemies by kind, shots, gems, particles, shadows) is one InstancedMesh.
import * as THREE from "three/webgpu";
import type { Content } from "../content/schema.ts";
import { F_ALIVE, F_BOSS, F_ELITE, F_HIDDEN, type Sim, type SimEvent } from "../sim/state.ts";
import { enemyGeometry, heroGeometry, projectileGeometry } from "./models.ts";

/** World units per sim unit. */
export const S = 1 / 16;

class Instances {
  readonly mesh: THREE.InstancedMesh;
  n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  private readonly c = new THREE.Color();
  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }
  begin(): void { this.n = 0; }
  push(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, r = 1, g = 1, b = 1, rx = 0, rz = 0): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.e.set(rx, ry, rz);
    this.q.setFromEuler(this.e);
    this.m.compose(this.v.set(x, y, z), this.q, this.sc.set(sx, sy, sz));
    this.mesh.setMatrixAt(this.n, this.m);
    this.mesh.setColorAt(this.n, this.c.setRGB(r, g, b));
    this.n++;
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s: number; r: number; g: number; b: number }
interface Ring { x: number; z: number; r: number; R: number; life: number; c: THREE.Color }

export class View {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.5, 300);
  private readonly canvas: HTMLCanvasElement;
  private c!: Content;
  private hero!: THREE.Mesh;
  private heroKey = "";
  private enemyMeshes: Instances[] = [];
  private bossMesh: Instances | null = null;
  private bossKey = "";
  private shadows!: Instances;
  private bolts!: Instances; private booms!: Instances; private coins!: Instances; private eshots!: Instances;
  private pools!: Instances; private teleFill!: Instances; private teleLine!: Instances; private rings!: Instances;
  private gems!: Instances; private gold!: Instances; private hearts!: Instances; private chests!: Instances; private magnets!: Instances;
  private shards!: Instances; private strikes!: Instances; private props!: Instances;
  private aura!: THREE.Mesh;
  private ground!: THREE.Mesh;
  private groundTex!: THREE.CanvasTexture;
  private hemi!: THREE.HemisphereLight;
  private particles: Particle[] = [];
  private ringFx: Ring[] = [];
  private trauma = 0;
  private phase = -1;
  private time = 0;
  private numbers: HTMLElement[] = [];
  private numberLife: { el: HTMLElement; x: number; y: number; z: number; life: number }[] = [];
  shakeEnabled = true;
  readonly ready: Promise<void>;
  backend = "";

  constructor(canvas: HTMLCanvasElement, private readonly fxLayer: HTMLElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.ready = this.renderer.init().then(() => {
      this.backend = (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL 2";
    });
    this.scene.background = new THREE.Color("#f3dfb6");
    this.scene.fog = new THREE.Fog("#f3dfb6", 40, 90);
    this.hemi = new THREE.HemisphereLight("#fff6e0", "#6b5a40", 1.6);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight("#ffffff", 1.6);
    sun.position.set(-8, 20, 10);
    this.scene.add(sun);
    this.buildStatic();
    for (let i = 0; i < 48; i++) {
      const el = document.createElement("div");
      el.className = "dmg";
      el.style.display = "none";
      fxLayer.appendChild(el);
      this.numbers.push(el);
    }
  }

  private buildStatic(): void {
    const sc = this.scene;
    const lit = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    const glow = (opacity = 1) => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    const flatCircle = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
    const white = (g: THREE.BufferGeometry) => {
      const n = g.attributes.position.count;
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      return g;
    };
    // Ground: a tiling two-tone texture on a plane that follows the player.
    const cv = document.createElement("canvas");
    cv.width = cv.height = 256;
    this.groundTex = new THREE.CanvasTexture(cv);
    this.groundTex.wrapS = this.groundTex.wrapT = THREE.RepeatWrapping;
    this.groundTex.repeat.set(16, 16);
    this.groundTex.colorSpace = THREE.SRGBColorSpace;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.groundTex, roughness: 1 }));
    sc.add(this.ground);
    this.shadows = new Instances(sc, flatCircle.clone(), new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.22, depthWrite: false }), 1200);
    this.props = new Instances(sc, projectileGeometry.tuft(), lit, 400);
    this.bolts = new Instances(sc, projectileGeometry.bolt(), new THREE.MeshBasicMaterial({ vertexColors: true }), 600);
    this.booms = new Instances(sc, projectileGeometry.boom(), lit, 100);
    this.coins = new Instances(sc, projectileGeometry.coin(), lit, 32);
    this.eshots = new Instances(sc, projectileGeometry.orb(), new THREE.MeshBasicMaterial({ vertexColors: true }), 800);
    this.pools = new Instances(sc, white(flatCircle.clone()), glow(0.45), 64);
    this.teleFill = new Instances(sc, white(flatCircle.clone()), glow(0.5), 128);
    this.teleLine = new Instances(sc, white(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), glow(0.5), 64);
    this.rings = new Instances(sc, white(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2)), glow(0.9), 160);
    this.gems = new Instances(sc, projectileGeometry.gem(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, emissive: "#223355", roughness: 0.3 }), 700);
    this.gold = new Instances(sc, projectileGeometry.coin(), lit, 300);
    this.hearts = new Instances(sc, projectileGeometry.heart(), lit, 40);
    this.chests = new Instances(sc, projectileGeometry.chest(), lit, 20);
    this.magnets = new Instances(sc, projectileGeometry.magnet(), lit, 10);
    this.shards = new Instances(sc, projectileGeometry.shard(), new THREE.MeshBasicMaterial({ vertexColors: true }), 900);
    this.strikes = new Instances(sc, white(new THREE.CylinderGeometry(0.25, 0.25, 1, 6).translate(0, 0.5, 0)), glow(1), 40);
    this.aura = new THREE.Mesh(white(new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: "#ff6b5a", transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    sc.add(this.aura);
  }

  /** (Re)builds the per-content meshes: hero, one instanced mesh per enemy kind, boss. */
  setContent(c: Content, hero: string): void {
    this.c = c;
    if (this.heroKey !== hero) {
      if (this.hero) this.scene.remove(this.hero);
      const h = c.heroes[hero];
      this.hero = new THREE.Mesh(heroGeometry(h.color, h.accent), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7 }));
      this.scene.add(this.hero);
      this.heroKey = hero;
    }
    for (const m of this.enemyMeshes) this.scene.remove(m.mesh);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 });
    this.enemyMeshes = Object.values(c.enemies).map((e) => new Instances(this.scene, enemyGeometry(e.shape, e.color), mat, 640));
    this.phase = -1;
  }

  private setPhase(i: number): void {
    if (i === this.phase) return;
    this.phase = i;
    const ph = this.c.stage.phases[i];
    const cv = this.groundTex.image as HTMLCanvasElement, x = cv.getContext("2d")!;
    x.fillStyle = ph.ground;
    x.fillRect(0, 0, 256, 256);
    // Soft blotches and specks (tileable: deterministic positions, wrapped at the edges).
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    x.fillStyle = ph.ground2;
    for (let k = 0; k < 26; k++) {
      const bx = rnd() * 256, by = rnd() * 256, br = 10 + rnd() * 26;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { x.beginPath(); x.ellipse(bx + ox, by + oy, br, br * 0.7, 0, 0, 7); x.fill(); }
    }
    x.fillStyle = ph.prop;
    x.globalAlpha = 0.4;
    for (let k = 0; k < 40; k++) x.fillRect(Math.floor(rnd() * 252), Math.floor(rnd() * 252), 3, 3);
    x.globalAlpha = 1;
    this.groundTex.needsUpdate = true;
    (this.scene.background as THREE.Color).set(ph.fog);
    (this.scene.fog as THREE.Fog).color.set(ph.fog);
    const dark = new THREE.Color(ph.ground).getHSL({ h: 0, s: 0, l: 0 }).l < 0.35;
    this.hemi.intensity = dark ? 2.2 : 1.6;
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Turns sim events into particles, rings, numbers and shake. */
  consume(events: SimEvent[]): void {
    for (const e of events) {
      if (e.t === "hit") {
        if (Math.random() < 0.5) this.burst(e.x * S, e.y * S, 2, "#fff3c4", 3, 0.25);
        this.number(e.x * S, e.y * S, e.dmg, e.crit);
      } else if (e.t === "kill") {
        this.burst(e.x * S, e.y * S, e.boss ? 60 : Math.min(14, 4 + e.size * 0.6), e.color, e.boss ? 12 : 5, e.boss ? 1 : 0.5);
        if (e.boss) this.trauma = Math.min(1, this.trauma + 0.8);
      } else if (e.t === "hurt") this.trauma = Math.min(1, this.trauma + 0.35);
      else if (e.t === "boom") this.ring(e.x * S, e.y * S, e.r * S, e.color);
      else if (e.t === "boss") this.trauma = Math.min(1, this.trauma + 0.6);
      else if (e.t === "level" || e.t === "evolve") this.ring(this.hero.position.x, this.hero.position.z, 5, "#ffd23f");
    }
  }

  private burst(x: number, z: number, n: number, color: string, speed: number, life: number): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && this.particles.length < 900; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
      this.particles.push({ x, y: 0.6, z, vx: Math.cos(a) * v, vy: 2 + Math.random() * 4, vz: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.6), max: life, s: 0.12 + Math.random() * 0.14, r: c.r, g: c.g, b: c.b });
    }
  }

  private ring(x: number, z: number, R: number, color: string): void {
    if (this.ringFx.length < 150) this.ringFx.push({ x, z, r: 0.2, R, life: 0.35, c: new THREE.Color(color) });
  }

  private number(x: number, z: number, v: number, crit: boolean): void {
    if (this.numberLife.length >= this.numbers.length) return;
    const el = this.numbers.find((n) => n.style.display === "none");
    if (!el) return;
    el.textContent = String(Math.round(v));
    el.className = crit ? "dmg crit" : "dmg";
    el.style.display = "block";
    this.numberLife.push({ el, x: x + (Math.random() - 0.5) * 0.4, y: 1.6, z, life: 0.7 });
  }

  /** Draws the sim. alpha = how far between the last two ticks (0..1). */
  render(sim: Sim, alpha: number, dt: number): void {
    this.time += dt;
    this.setPhase(sim.phase);
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const p = sim.player, px = lerp(p.px, p.x) * S, pz = lerp(p.py, p.y) * S;
    const c = this.c;

    // Hero bob, facing and i-frame blink.
    const bob = p.moving ? Math.abs(Math.sin(this.time * 12)) * 0.12 : 0;
    this.hero.position.set(px, bob, pz);
    this.hero.rotation.y = Math.atan2(p.dirX, p.dirY);
    const hs = c.player.moveSpeed > 0 ? 9 * S * 1.15 : 1;
    this.hero.scale.setScalar(hs);
    this.hero.visible = !(p.inv > 0 && Math.floor(this.time * 20) % 2 === 0);

    // Ground and props follow the player.
    this.ground.position.set(Math.round(px / 8) * 8, 0, Math.round(pz / 8) * 8);
    this.groundTex.offset.set((this.ground.position.x / 240) * 16, (-this.ground.position.z / 240) * 16);
    this.props.begin();
    const cell = 6, cx0 = Math.floor(px / cell), cz0 = Math.floor(pz / cell);
    const ph = c.stage.phases[sim.phase], pc = new THREE.Color(ph.prop);
    for (let i = -6; i <= 6; i++) for (let j = -5; j <= 6; j++) {
      const cx = cx0 + i, cz = cz0 + j;
      const h = (Math.imul(cx, 374761393) ^ Math.imul(cz, 668265263)) >>> 0;
      if (h % 3) continue;
      const ox = ((h >>> 8) % 100) / 100, oz = ((h >>> 16) % 100) / 100, s = 0.3 + ((h >>> 4) % 10) / 25;
      this.props.push((cx + ox) * cell, 0, (cz + oz) * cell, s, s, s, (h % 628) / 100, pc.r, pc.g, pc.b);
    }
    this.props.end();

    // Enemies: one instanced mesh per kind; the boss gets its own crowned mesh.
    const en = sim.en;
    for (const m of this.enemyMeshes) m.begin();
    this.shadows.begin();
    this.shadows.push(px, 0.02, pz, 0.7, 1, 0.7);
    let bossDrawn = false;
    for (let k = 0; k < en.listN; k++) {
      const i = en.list[k];
      if (!(en.flags[i] & F_ALIVE) || en.flags[i] & F_HIDDEN) continue;
      const x = lerp(en.px[i], en.x[i]) * S, z = lerp(en.py[i], en.y[i]) * S, r = en.r[i] * S;
      const f = en.flash[i] > 0 ? 4 : 1;
      const hop = Math.abs(Math.sin(en.ph[i] * 6)) * 0.08 * r;
      // Turn toward the player but keep faces toward the camera so every enemy stays readable.
      const ry = Math.max(-1.1, Math.min(1.1, Math.atan2(p.x - en.x[i], p.y - en.y[i]) * 0.5));
      const squash = 1 + Math.sin(en.ph[i] * 9) * 0.06;
      this.shadows.push(x, 0.02, z, r * 1.05, 1, r * 1.05);
      if (en.flags[i] & F_BOSS && sim.boss) {
        const id = sim.boss.id;
        if (this.bossKey !== id) {
          if (this.bossMesh) this.scene.remove(this.bossMesh.mesh);
          const B = c.bosses[id];
          this.bossMesh = new Instances(this.scene, enemyGeometry(B.shape, B.color, true), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7 }), 1);
          this.bossKey = id;
        }
        this.bossMesh!.begin();
        this.bossMesh!.push(x, hop, z, r, r * squash, r, ry, f, f, f);
        this.bossMesh!.end();
        bossDrawn = true;
        continue;
      }
      const m = this.enemyMeshes[en.type[i]];
      if (!m) continue;
      const elite = en.flags[i] & F_ELITE;
      m.push(x, hop, z, r / Math.sqrt(squash), r * squash, r / Math.sqrt(squash), ry, f * (elite ? 1.35 : 1), f * (elite ? 1.15 : 1), f * (elite ? 0.7 : 1));
    }
    if (!bossDrawn && this.bossMesh) { this.bossMesh.begin(); this.bossMesh.end(); }
    for (const m of this.enemyMeshes) m.end();

    // Player weapons.
    this.bolts.begin(); this.booms.begin();
    for (const b of sim.shots) {
      const x = lerp(b.px, b.x) * S, z = lerp(b.py, b.y) * S, r = b.r * S;
      if (b.kind === "bolt") this.bolts.push(x, 0.9, z, r * 1.4, r * 1.4, r * 1.4, Math.atan2(b.vx, b.vy), 1.2, 1.1, 0.6);
      else this.booms.push(x, 0.9, z, r, r, r, this.time * 14);
    }
    this.bolts.end(); this.booms.end();
    this.coins.begin();
    for (const o of sim.orbit.coins) this.coins.push(o.x * S, 0.9, o.y * S, 8 * S * 1.2, 8 * S * 1.2, 8 * S * 1.2, this.time * 6);
    this.coins.end();
    this.pools.begin();
    for (const q of sim.pools) {
      const k = Math.min(1, q.life / 0.3, (q.maxLife - q.life) / 0.2 + 0.2);
      this.pools.push(q.x * S, 0.04, q.y * S, q.r * S, 1, q.r * S, 0, 1 * k, 0.69 * k, 0.24 * k);
    }
    this.pools.end();
    this.aura.visible = sim.aura.radius > 0;
    if (this.aura.visible) {
      const R = sim.aura.radius * S * (1 + Math.sin(this.time * 6) * 0.03);
      this.aura.position.set(px, 0.05, pz);
      this.aura.scale.set(R, 1, R);
    }
    this.strikes.begin();
    for (const s of sim.strikes) this.strikes.push(s.x * S, 0, s.y * S, s.life * 4, 14, s.life * 4, 0, 0.62, 0.83, 1);
    this.strikes.end();

    // Enemy shots and telegraphs (fill grows with the tell; blinks in the last 30%).
    this.eshots.begin();
    const col = new THREE.Color();
    for (const b of sim.eshots) {
      col.set(b.color);
      const r = b.r * S * 1.3;
      this.eshots.push(lerp(b.px, b.x) * S, 0.8, lerp(b.py, b.y) * S, r, r, r, 0, col.r * 1.4, col.g * 1.4, col.b * 1.4);
    }
    this.eshots.end();
    this.teleFill.begin(); this.teleLine.begin(); this.rings.begin();
    for (const q of sim.tele) {
      col.set(q.color);
      const k = Math.min(1, q.t / q.T), blink = k > 0.7 ? 0.55 + 0.45 * Math.sin(this.time * 40) : 1;
      const a = q.fired ? Math.max(0, q.post / 0.25) * 1.2 : (0.25 + 0.5 * k) * blink;
      if (q.kind === "circle") {
        this.teleFill.push(q.x * S, 0.05, q.y * S, q.r * S * (q.fired ? 1 : k), 1, q.r * S * (q.fired ? 1 : k), 0, col.r * a, col.g * a, col.b * a);
        this.rings.push(q.x * S, 0.06, q.y * S, q.r * S, 1, q.r * S, 0, col.r, col.g, col.b);
      } else {
        const dx = q.x2 - q.x, dy = q.y2 - q.y, L = Math.hypot(dx, dy);
        this.teleLine.push(((q.x + q.x2) / 2) * S, 0.05, ((q.y + q.y2) / 2) * S, q.w * S, 1, L * S, Math.atan2(dx, dy), col.r * a, col.g * a, col.b * a);
      }
    }
    for (const r of this.ringFx) {
      r.life -= dt;
      r.r += (r.R - r.r) * Math.min(1, dt * 10);
      const a = Math.max(0, r.life / 0.35);
      this.rings.push(r.x, 0.07, r.z, r.r, 1, r.r, 0, r.c.r * a, r.c.g * a, r.c.b * a);
    }
    this.ringFx = this.ringFx.filter((r) => r.life > 0);
    this.teleFill.end(); this.teleLine.end(); this.rings.end();

    // Pickups.
    this.gems.begin(); this.gold.begin(); this.hearts.begin(); this.chests.begin(); this.magnets.begin();
    const spin = this.time * 2.5, hover = 0.45 + Math.sin(this.time * 4) * 0.08;
    for (const q of sim.pickups) {
      const x = q.x * S, z = q.y * S;
      if (q.kind === "xp") {
        const big = q.v >= 15, mid = q.v >= 3, s = big ? 0.42 : mid ? 0.3 : 0.22;
        this.gems.push(x, hover, z, s, s, s, spin, big ? 0.75 : mid ? 0.35 : 0.35, big ? 0.35 : mid ? 0.95 : 0.65, big ? 1 : mid ? 0.5 : 1.1);
      } else if (q.kind === "gold") this.gold.push(x, hover, z, 0.28, 0.28, 0.28, spin);
      else if (q.kind === "heart") this.hearts.push(x, hover + 0.1, z, 0.35, 0.35, 0.35, spin);
      else if (q.kind === "chest") this.chests.push(x, 0, z, 0.5, 0.5, 0.5, Math.sin(this.time * 2) * 0.2);
      else this.magnets.push(x, hover + 0.1, z, 0.4, 0.4, 0.4, spin);
    }
    this.gems.end(); this.gold.end(); this.hearts.end(); this.chests.end(); this.magnets.end();
    this.shadows.end();

    // Particles.
    this.shards.begin();
    for (const q of this.particles) {
      q.life -= dt;
      q.vy -= 18 * dt;
      q.x += q.vx * dt; q.y = Math.max(0.05, q.y + q.vy * dt); q.z += q.vz * dt;
      q.vx *= 0.96; q.vz *= 0.96;
      const s = q.s * Math.max(0.2, q.life / q.max);
      this.shards.push(q.x, q.y, q.z, s, s, s, q.life * 9, q.r, q.g, q.b, q.life * 7);
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    this.shards.end();

    // Camera: fixed tilt, distance fit to the sim's logical view, trauma shake.
    const v = c.stage.view, tilt = THREE.MathUtils.degToRad(58), fovV = THREE.MathUtils.degToRad(this.camera.fov);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * this.camera.aspect);
    // The sim's view is fixed (fair runs on every device). Landscape fits it whole; portrait fits its
    // height so nothing pops in at the top or bottom, keeping at least 120 units visible each side.
    const fitW = (w: number) => (w * S) / Math.tan(fovH / 2);
    const fitH = (h: number) => (h * S * Math.sin(tilt)) / Math.tan(fovV / 2);
    const dist = this.camera.aspect >= 1 ? Math.max(fitW(v.halfWidth * 0.92), fitH(v.halfHeight * 0.95)) : Math.min(fitW(120), fitH(v.halfHeight * 1.05));
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist * 1.1;
    fog.far = dist * 2.4;
    this.camera.far = dist * 3;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sh = this.shakeEnabled ? this.trauma * this.trauma * 0.6 : 0;
    const jx = (Math.random() * 2 - 1) * sh, jz = (Math.random() * 2 - 1) * sh;
    this.camera.position.set(px + jx, Math.sin(tilt) * dist, pz + Math.cos(tilt) * dist + jz);
    this.camera.lookAt(px + jx, 0, pz + jz);
    this.camera.updateProjectionMatrix();

    // Damage numbers (DOM), projected each frame.
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, pv = new THREE.Vector3();
    for (const n of this.numberLife) {
      n.life -= dt;
      n.y += dt * 1.2;
      pv.set(n.x, n.y, n.z).project(this.camera);
      n.el.style.transform = `translate(${((pv.x + 1) / 2) * w}px, ${((1 - pv.y) / 2) * h}px) translate(-50%, -50%)`;
      n.el.style.opacity = String(Math.min(1, n.life / 0.3));
      if (n.life <= 0) n.el.style.display = "none";
    }
    this.numberLife = this.numberLife.filter((n) => n.life > 0);

    this.renderer.render(this.scene, this.camera);
  }

  /** Screen point to sim coordinates on the ground plane (mouse steering). */
  screenToSim(sx: number, sy: number): [number, number] | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
    return [hit.x / S, hit.z / S];
  }

  drawCalls(): number {
    return (this.renderer.info.render as { drawCalls?: number; calls?: number }).drawCalls ?? (this.renderer.info.render as { calls?: number }).calls ?? 0;
  }
}
