// Uniform spatial hash, rebuilt every tick with a counting sort (no per-tick allocation).
// Cell size ~ 1-2x enemy diameter. Hash collisions are harmless: callers distance-check.
export class SpatialHash {
  readonly cell: number;
  private readonly mask: number;
  private readonly start: Int32Array;
  private readonly count: Int32Array;
  private items: Int32Array;
  private keys: Int32Array;
  private readonly seen = new Int32Array(256);

  constructor(cell = 32, tableBits = 12, capacity = 1024) {
    this.cell = cell;
    this.mask = (1 << tableBits) - 1;
    this.start = new Int32Array(this.mask + 2);
    this.count = new Int32Array(this.mask + 1);
    this.items = new Int32Array(capacity);
    this.keys = new Int32Array(capacity);
  }

  private key(cx: number, cy: number): number {
    return (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & this.mask;
  }

  /** ids[i] at (xs[ids[i]], ys[ids[i]]) for i < n. */
  build(ids: Int32Array, n: number, xs: Float64Array, ys: Float64Array): void {
    if (n > this.items.length) {
      this.items = new Int32Array(n * 2);
      this.keys = new Int32Array(n * 2);
    }
    this.count.fill(0);
    for (let i = 0; i < n; i++) {
      const id = ids[i];
      const k = this.key(Math.floor(xs[id] / this.cell), Math.floor(ys[id] / this.cell));
      this.keys[i] = k;
      this.count[k]++;
    }
    let acc = 0;
    for (let k = 0; k <= this.mask; k++) {
      this.start[k] = acc;
      acc += this.count[k];
    }
    this.start[this.mask + 1] = acc;
    this.count.fill(0);
    for (let i = 0; i < n; i++) {
      const k = this.keys[i];
      this.items[this.start[k] + this.count[k]++] = ids[i];
    }
  }

  /** Calls fn(id) for every id in cells overlapping the circle (x, y, r). Ids may repeat if cells hash alike. */
  query(x: number, y: number, r: number, fn: (id: number) => void): void {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    // Two cells can hash to one bucket: visit each bucket once so no id is reported twice.
    const seen = this.seen;
    let ns = 0;
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = this.key(cx, cy);
        let dup = false;
        for (let j = 0; j < ns; j++) if (seen[j] === k) { dup = true; break; }
        if (dup) continue;
        if (ns < seen.length) seen[ns++] = k;
        const s = this.start[k], e = s + this.count[k];
        for (let i = s; i < e; i++) fn(this.items[i]);
      }
  }
}
