// Procedural low-poly models, built from primitives with baked vertex colours (no asset files).
// Every model fits a unit-radius footprint; instances are scaled by the entity's radius.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Part = { g: THREE.BufferGeometry; c: string; p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] };

function bake(parts: Part[]): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const part of parts) {
    let g = part.g.index ? part.g.toNonIndexed() : part.g.clone();
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    e.set(...(part.r ?? [0, 0, 0]));
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(...(part.p ?? [0, 0, 0])), q, new THREE.Vector3(...(part.s ?? [1, 1, 1])));
    g.applyMatrix4(m);
    const col = new THREE.Color(part.c);
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    g.computeVertexNormals();
    out.push(g);
  }
  const merged = mergeGeometries(out, false)!;
  merged.computeBoundingSphere();
  return merged;
}

const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k)));
  return "#" + c.getHexString();
};
const INK = "#1d1420";
const eyes = (y: number, z: number, spread = 0.28, size = 0.13): Part[] => [
  { g: new THREE.BoxGeometry(size * 2, size * 2.2, size * 0.5), c: "#ffffff", p: [-spread, y, z] },
  { g: new THREE.BoxGeometry(size * 2, size * 2.2, size * 0.5), c: "#ffffff", p: [spread, y, z] },
  { g: new THREE.BoxGeometry(size, size * 1.4, size * 0.6), c: INK, p: [-spread, y - size * 0.2, z + size * 0.1] },
  { g: new THREE.BoxGeometry(size, size * 1.4, size * 0.6), c: INK, p: [spread, y - size * 0.2, z + size * 0.1] },
];

export function crown(color = "#ffd23f", y = 1, size = 0.55): Part[] {
  const parts: Part[] = [{ g: new THREE.CylinderGeometry(size, size, size * 0.35, 10, 1, true), c: color, p: [0, y, 0] }];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push({ g: new THREE.ConeGeometry(size * 0.22, size * 0.55, 4), c: color, p: [Math.cos(a) * size * 0.85, y + size * 0.42, Math.sin(a) * size * 0.85] });
  }
  parts.push({ g: new THREE.OctahedronGeometry(size * 0.18), c: "#e8473a", p: [0, y + 0.05, size] });
  return parts;
}

/** Enemy and boss bodies by shape key. */
export function enemyGeometry(shape: string, color: string, boss = false): THREE.BufferGeometry {
  const dark = shade(color, 0.7), light = shade(color, 1.25);
  const extra = boss ? crown("#ffd23f", 1.25, 0.5) : [];
  switch (shape) {
    case "blob":
      return bake([{ g: new THREE.IcosahedronGeometry(1, 1), c: color, p: [0, 0.75, 0], s: [1, 0.75, 1] }, ...eyes(1.08, 0.9, 0.34, 0.17), ...extra]);
    case "bat":
      return bake([
        { g: new THREE.OctahedronGeometry(0.7), c: color, p: [0, 1, 0] },
        { g: new THREE.BoxGeometry(1.1, 0.08, 0.6), c: dark, p: [-0.9, 1.1, 0], r: [0, 0, 0.4] },
        { g: new THREE.BoxGeometry(1.1, 0.08, 0.6), c: dark, p: [0.9, 1.1, 0], r: [0, 0, -0.4] },
        { g: new THREE.ConeGeometry(0.15, 0.4, 4), c: dark, p: [-0.3, 1.65, 0] },
        { g: new THREE.ConeGeometry(0.15, 0.4, 4), c: dark, p: [0.3, 1.65, 0] },
        ...eyes(1.05, 0.62, 0.24, 0.14), ...extra,
      ]);
    case "skel":
      return bake([
        { g: new THREE.CylinderGeometry(0.45, 0.55, 0.9, 6), c: color, p: [0, 0.55, 0] },
        { g: new THREE.IcosahedronGeometry(0.55, 0), c: light, p: [0, 1.4, 0] },
        { g: new THREE.BoxGeometry(0.18, 0.7, 0.18), c: dark, p: [-0.65, 0.7, 0], r: [0, 0, 0.3] },
        { g: new THREE.BoxGeometry(0.18, 0.7, 0.18), c: dark, p: [0.65, 0.7, 0], r: [0, 0, -0.3] },
        ...eyes(1.45, 0.52, 0.22, 0.16), ...extra,
      ]);
    case "ghost":
      return bake([
        { g: new THREE.ConeGeometry(0.85, 1.4, 7), c: color, p: [0, 0.9, 0], r: [Math.PI, 0, 0] },
        { g: new THREE.IcosahedronGeometry(0.72, 1), c: light, p: [0, 1.6, 0] },
        ...eyes(1.65, 0.68, 0.26, 0.16), ...extra,
      ]);
    case "imp":
      return bake([
        { g: new THREE.DodecahedronGeometry(0.85, 0), c: color, p: [0, 0.9, 0] },
        { g: new THREE.ConeGeometry(0.18, 0.6, 4), c: dark, p: [-0.42, 1.75, 0], r: [0, 0, 0.35] },
        { g: new THREE.ConeGeometry(0.18, 0.6, 4), c: dark, p: [0.42, 1.75, 0], r: [0, 0, -0.35] },
        ...eyes(1.05, 0.8, 0.3, 0.16), ...extra,
      ]);
    case "vine":
      return bake([
        { g: new THREE.CylinderGeometry(0.55, 0.75, 0.6, 6), c: dark, p: [0, 0.3, 0] },
        { g: new THREE.CylinderGeometry(0.4, 0.55, 0.6, 6), c: color, p: [0, 0.85, 0] },
        { g: new THREE.ConeGeometry(0.45, 0.8, 6), c: light, p: [0, 1.5, 0] },
        { g: new THREE.BoxGeometry(0.7, 0.06, 0.35), c: light, p: [0.6, 1.0, 0], r: [0, 0.3, -0.5] },
        { g: new THREE.BoxGeometry(0.7, 0.06, 0.35), c: light, p: [-0.6, 0.7, 0], r: [0, -0.3, 0.5] },
        ...eyes(0.95, 0.42, 0.2, 0.12), ...extra,
      ]);
    case "frog":
      return bake([
        { g: new THREE.IcosahedronGeometry(1, 1), c: color, p: [0, 0.55, 0], s: [1.1, 0.55, 1] },
        { g: new THREE.IcosahedronGeometry(0.3, 0), c: light, p: [-0.45, 1.0, 0.35] },
        { g: new THREE.IcosahedronGeometry(0.3, 0), c: light, p: [0.45, 1.0, 0.35] },
        ...eyes(1.05, 0.66, 0.45, 0.15), ...extra,
      ]);
    case "wisp":
      return bake([
        { g: new THREE.OctahedronGeometry(0.85, 0), c: color, p: [0, 1.1, 0] },
        { g: new THREE.OctahedronGeometry(0.45, 0), c: "#ffffff", p: [0, 1.1, 0], s: [1, 1.6, 1] },
        { g: new THREE.ConeGeometry(0.4, 0.9, 5), c: light, p: [0, 0.35, 0], r: [Math.PI, 0, 0] },
        ...eyes(1.15, 0.6, 0.2, 0.11), ...extra,
      ]);
    case "harpy":
    default:
      return bake([
        { g: new THREE.TetrahedronGeometry(0.9, 0), c: color, p: [0, 1, 0], r: [0.6, 0.8, 0] },
        { g: new THREE.BoxGeometry(1.2, 0.08, 0.7), c: light, p: [-0.95, 1.2, 0], r: [0, 0, 0.5] },
        { g: new THREE.BoxGeometry(1.2, 0.08, 0.7), c: light, p: [0.95, 1.2, 0], r: [0, 0, -0.5] },
        { g: new THREE.ConeGeometry(0.15, 0.4, 4), c: "#ffd23f", p: [0, 1.0, 0.75], r: [Math.PI / 2, 0, 0] },
        ...eyes(1.25, 0.55, 0.2, 0.11), ...extra,
      ]);
  }
}

/** The hero: a royal cube with a crown, in the hero's colours. */
export function heroGeometry(color: string, accent: string): THREE.BufferGeometry {
  return bake([
    { g: new THREE.BoxGeometry(1.5, 1.4, 1.5), c: color, p: [0, 0.8, 0] },
    { g: new THREE.BoxGeometry(1.56, 0.25, 1.56), c: accent, p: [0, 0.35, 0] },
    { g: new THREE.BoxGeometry(0.5, 0.25, 0.1), c: "#fff3c4", p: [0, 0.95, 0.76] },
    ...eyes(1.05, 0.78, 0.33, 0.16),
    ...crown("#ffd23f", 1.72, 0.55),
  ]);
}

export const projectileGeometry = {
  bolt: () => bake([{ g: new THREE.OctahedronGeometry(1, 0), c: "#fff3c4", s: [0.6, 0.6, 1.4] }]),
  boom: () => bake(crown("#c9a0ff", 0, 1)),
  coin: () => bake([{ g: new THREE.CylinderGeometry(1, 1, 0.3, 10), c: "#ffd23f", r: [Math.PI / 2, 0, 0] }, { g: new THREE.CylinderGeometry(0.6, 0.6, 0.34, 10), c: "#e0a526", r: [Math.PI / 2, 0, 0] }]),
  orb: () => bake([{ g: new THREE.IcosahedronGeometry(1, 0), c: "#ffffff" }]),
  gem: () => bake([{ g: new THREE.OctahedronGeometry(1, 0), c: "#ffffff", s: [0.7, 1, 0.7] }]),
  heart: () => bake([
    { g: new THREE.IcosahedronGeometry(0.55, 0), c: "#e8473a", p: [-0.35, 0.2, 0] },
    { g: new THREE.IcosahedronGeometry(0.55, 0), c: "#e8473a", p: [0.35, 0.2, 0] },
    { g: new THREE.ConeGeometry(0.75, 0.9, 4), c: "#e8473a", p: [0, -0.35, 0], r: [Math.PI, 0, 0] },
  ]),
  chest: () => bake([
    { g: new THREE.BoxGeometry(1.6, 0.9, 1.1), c: "#8a5a2a", p: [0, 0.45, 0] },
    { g: new THREE.BoxGeometry(1.7, 0.35, 1.2), c: "#a8743a", p: [0, 1.05, 0] },
    { g: new THREE.BoxGeometry(0.3, 0.4, 0.1), c: "#ffd23f", p: [0, 0.75, 0.58] },
  ]),
  magnet: () => bake([
    { g: new THREE.TorusGeometry(0.7, 0.25, 6, 10, Math.PI), c: "#e8473a", r: [0, 0, Math.PI] },
    { g: new THREE.BoxGeometry(0.5, 0.35, 0.5), c: "#cfd6e0", p: [-0.7, 0.15, 0] },
    { g: new THREE.BoxGeometry(0.5, 0.35, 0.5), c: "#cfd6e0", p: [0.7, 0.15, 0] },
  ]),
  shard: () => bake([{ g: new THREE.TetrahedronGeometry(1, 0), c: "#ffffff" }]),
  tuft: () => bake([
    { g: new THREE.ConeGeometry(0.25, 1, 4), c: "#ffffff", p: [0, 0.5, 0], r: [0, 0, 0.2] },
    { g: new THREE.ConeGeometry(0.22, 0.8, 4), c: "#ffffff", p: [0.3, 0.4, 0.1], r: [0, 0, -0.3] },
    { g: new THREE.ConeGeometry(0.2, 0.7, 4), c: "#ffffff", p: [-0.3, 0.35, -0.1], r: [0.2, 0, 0.3] },
  ]),
  rock: () => bake([{ g: new THREE.DodecahedronGeometry(1, 0), c: "#ffffff", s: [1, 0.6, 0.9] }]),
};
