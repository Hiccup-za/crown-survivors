// Tiny synthesized sound effects (WebAudio oscillators), throttled so hordes don't clip.
let ac: AudioContext | null = null;
let muted = false;
const last: Record<string, number> = {};

export function unlockAudio(): void {
  if (!ac) {
    try {
      ac = new AudioContext();
    } catch {
      ac = null;
    }
  }
  void ac?.resume();
}
export const setMuted = (m: boolean) => { muted = m; };

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, key = "", gapMs = 0): void {
  if (!ac || muted) return;
  const now = performance.now();
  if (key && gapMs && now - (last[key] ?? 0) < gapMs) return;
  if (key) last[key] = now;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur);
}

let chain = 0, chainAt = 0;
export const sfx = {
  hit: () => tone(220 + Math.random() * 60, 0.05, "square", 0.025, -80, "hit", 45),
  kill: () => tone(330, 0.08, "triangle", 0.04, -200, "kill", 35),
  gem: () => {
    const now = performance.now();
    chain = now - chainAt < 400 ? Math.min(chain + 1, 14) : 0;
    chainAt = now;
    tone(660 + chain * 40, 0.06, "sine", 0.04, 0, "gem", 30);
  },
  gold: () => tone(1200, 0.08, "square", 0.025, 300, "gold", 50),
  hurt: () => tone(140, 0.18, "sawtooth", 0.07, -60, "hurt", 120),
  level: () => { tone(523, 0.12, "triangle", 0.06); setTimeout(() => tone(784, 0.18, "triangle", 0.06), 90); },
  pick: () => tone(880, 0.12, "triangle", 0.05, 300),
  boss: () => { tone(110, 0.6, "sawtooth", 0.08, -40); tone(165, 0.6, "square", 0.04, -60); },
  boom: () => tone(90, 0.25, "sawtooth", 0.06, -40, "boom", 90),
  zap: () => tone(1400, 0.1, "square", 0.03, -1200, "zap", 60),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.25, "triangle", 0.07), i * 120)),
  die: () => tone(300, 0.7, "sawtooth", 0.07, -260),
  click: () => tone(700, 0.04, "square", 0.03),
};
