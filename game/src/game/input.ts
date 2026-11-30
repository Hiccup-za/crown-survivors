// Keyboard, mouse-steer and touch-joystick input, merged into one move vector.
import type { Input } from "../sim/step.ts";

export class Controls {
  private keys = new Set<string>();
  private mouse: { on: boolean; x: number; y: number } = { on: false, x: 0, y: 0 };
  private joy: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  private readonly joyEl = document.getElementById("joy")!;
  enabled = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly toSim: (x: number, y: number) => [number, number] | null) {
    addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return this.keys.clear();
      this.keys.add(e.key.toLowerCase());
    });
    addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener("blur", () => { this.keys.clear(); this.mouse.on = false; this.endJoy(); });
    canvas.addEventListener("pointerdown", (e) => {
      if (!this.enabled) return;
      if (e.pointerType === "touch") {
        this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
        this.joyEl.hidden = false;
        this.joyEl.style.left = `${e.clientX}px`;
        this.joyEl.style.top = `${e.clientY}px`;
      } else this.mouse = { on: true, x: e.clientX, y: e.clientY };
    });
    addEventListener("pointermove", (e) => {
      if (this.joy && e.pointerId === this.joy.id) { this.joy.x = e.clientX; this.joy.y = e.clientY; }
      if (this.mouse.on) { if (e.buttons === 0) this.mouse.on = false; else { this.mouse.x = e.clientX; this.mouse.y = e.clientY; } }
    });
    const up = (e: PointerEvent) => {
      if (this.joy && e.pointerId === this.joy.id) this.endJoy();
      if (e.pointerType !== "touch") this.mouse.on = false;
    };
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  }

  private endJoy(): void { this.joy = null; this.joyEl.hidden = true; }

  read(px: number, py: number): Input {
    let mx = 0, my = 0;
    const k = this.keys;
    if (k.has("a") || k.has("arrowleft")) mx -= 1;
    if (k.has("d") || k.has("arrowright")) mx += 1;
    if (k.has("w") || k.has("arrowup")) my -= 1;
    if (k.has("s") || k.has("arrowdown")) my += 1;
    if (mx || my) return { mx, my };
    if (this.joy) {
      let dx = this.joy.x - this.joy.ox, dy = this.joy.y - this.joy.oy;
      const l = Math.hypot(dx, dy), max = 55;
      if (l > max) { this.joy.ox = this.joy.x - (dx / l) * max; this.joy.oy = this.joy.y - (dy / l) * max; dx = (dx / l) * max; dy = (dy / l) * max; }
      this.joyEl.style.left = `${this.joy.ox}px`;
      this.joyEl.style.top = `${this.joy.oy}px`;
      (this.joyEl.firstElementChild as HTMLElement).style.transform = `translate(${dx}px, ${dy}px)`;
      if (l < 6) return { mx: 0, my: 0 };
      const s = Math.min(1, l / 40);
      // Screen up is world -y (the camera looks north), so screen axes map straight onto sim axes.
      return { mx: (dx / (l || 1)) * s, my: (dy / (l || 1)) * s };
    }
    if (this.mouse.on) {
      const t = this.toSim(this.mouse.x, this.mouse.y);
      if (!t) return { mx: 0, my: 0 };
      const dx = t[0] - px, dy = t[1] - py, l = Math.hypot(dx, dy);
      if (l < 8) return { mx: 0, my: 0 };
      const s = Math.min(1, l / 24);
      return { mx: (dx / l) * s, my: (dy / l) * s };
    }
    return { mx: 0, my: 0 };
  }

  has(key: string): boolean { return this.keys.has(key); }
  consume(key: string): boolean { const h = this.keys.has(key); this.keys.delete(key); return h; }
}
