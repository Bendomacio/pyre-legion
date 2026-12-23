import type { Vec2 } from '../contracts/app';
/** Uniform spatial hash. Rebuilt every step; no allocation after construction. */
export class Grid {
  private head: Int32Array; private next = new Int32Array(256); private n: number; private half: number; private cell: number;
  constructor(half: number, cell = 1.6) { this.half = half; this.cell = cell; this.n = Math.ceil((half * 2) / cell) + 1; this.head = new Int32Array(this.n * this.n); }
  private c(v: number) { const i = Math.floor((v + this.half) / this.cell); return i < 0 ? 0 : i >= this.n ? this.n - 1 : i; }
  build(items: readonly Vec2[]) {
    this.head.fill(-1); if (this.next.length < items.length) this.next = new Int32Array(items.length * 2);
    for (let i = 0; i < items.length; i++) { const k = this.c(items[i].z) * this.n + this.c(items[i].x); this.next[i] = this.head[k]; this.head[k] = i; }
  }
  /** Calls fn with the index of every item in cells touching the circle. Callers do the exact distance test. */
  near(x: number, z: number, r: number, fn: (i: number) => void) {
    const x0 = this.c(x - r), x1 = this.c(x + r), z0 = this.c(z - r), z1 = this.c(z + r);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) for (let i = this.head[cz * this.n + cx]; i >= 0; i = this.next[i]) fn(i);
  }
}
/** Where segment p-q crosses segment a-b, as a fraction of p-q, or -1. */
export function crossing(px: number, pz: number, qx: number, qz: number, a: Vec2, b: Vec2): number {
  const rx = qx - px, rz = qz - pz, sx = b.x - a.x, sz = b.z - a.z, d = rx * sz - rz * sx; if (Math.abs(d) < 1e-9) return -1;
  const t = ((a.x - px) * sz - (a.z - pz) * sx) / d, u = ((a.x - px) * rz - (a.z - pz) * rx) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}
export function segDist(x: number, z: number, a: Vec2, b: Vec2): number {
  const sx = b.x - a.x, sz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz || 1e-9)));
  return Math.hypot(x - a.x - sx * t, z - a.z - sz * t);
}
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
