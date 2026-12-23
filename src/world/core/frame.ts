/** Everything an effect can draw in one frame. Effects push plain numbers here; the renderer uploads and draws them. */
import { hash, type V3 } from './math';
export const SHEET = { flame: 0, wall: 1, orb: 2, blast: 3, glow: 4, puff: 5, /** a drawn figure of flame: frame = how far it looks to the right (-1..1, +10 = back turned), erode = breath */ soul: 6 } as const;
export const PAL = { spell: 0, legion: 1, gold: 2, ice: 3, ash: 4, cold: 5, /** curses: crimson into violet */ hex: 6, /** Spirits of Solerai: pale gold heart, crimson edge */ soul: 7 } as const;
export interface SpriteOpt { p: V3; w: number; h: number; sheet: number; frame: number; pal?: number; op?: number; axis?: V3 | null; heat?: number; erode?: number; seed?: number; rot?: number; smoke?: number; detail?: number; v?: number; soft?: number; }
export interface SparkOpt { p: V3; age: number; dir?: V3; spread?: number; speed?: number; life?: number; g?: number; drag?: number; size?: number; bright?: number; pal?: number; curl?: number; seg?: V3; mode?: 0 | 1 | 2; window?: number; jitter?: number; stretch?: number; seed?: number; blocks?: number; }
export interface Light { x: number; y: number; z: number; r: number; g: number; b: number; i: number; rad: number; }
export interface Mark { x: number; z: number; rx: number; rz: number; rot: number; type: number; a: number; b: number; c: number; pal: number; /** metres above the floor */ y?: number; }
export interface Rock { p: V3; s: V3; rx: number; ry: number; rz: number; heat: number; ice: number; pal: number; }
const LC: V3[] = [[1, .40, .10], [1, .10, .16], [1, .66, .22], [.38, .68, 1], [1, 1, 1], [.75, .88, 1], [.85, .10, .62], [1, .52, .26]];
export const MAXS = 4096, MAXE = 192, MAXB = 512;
export class Frame {
  t = 0; dt = 0; cam: V3 = [0, 0, 0]; up: V3 = [0, 1, 0]; detail = 1; /** arena: blasts stay low, wide and short so silhouettes read */ low = false; /** reduced motion: no flashes, no shake */ calm = false; holeDir: V3 = [0, 1, 0]; cold = 0;
  nS = 0; sA = new Float32Array(MAXS * 20); sP = new Float32Array(MAXS * 3);
  nE = 0; emit = new Float32Array(MAXE * 6 * 4); nB = 0; block = new Float32Array(MAXB * 2);
  lights: Light[] = []; nL = 0;
  nD = 0; dA = new Float32Array(256 * 12);
  nX = 0; xA = new Float32Array(256 * 8);
  marks: Mark[] = []; rocks: Rock[] = []; /** infused comet bodies, drawn with the comet model when it is loaded */ comets: { p: V3; d: V3; s: number; spin: number; glow: number }[] = []; cometModel = false; /** 0..1: the silence after the blast, moonlight takes the scene back */ quiet = 0; /** cold edge light on foes outside the arena view */ foeRim = 0;
  shake = 0; white = 0; sky = 0; hole = 0; exposure = 1; ca = 0;
  /** Tells the effects where they are seen from. Must run before they do, or flames would face the previous frame's camera and scrubbing would not repeat. */
  look(c: { p: V3; l: V3 }) { this.cam = c.p; const d = [c.l[0] - c.p[0], c.l[1] - c.p[1], c.l[2] - c.p[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, dy = d[1] / l, h = Math.hypot(d[0], d[2]) / l || 1e-3, u = [-d[0] / l * dy / h * .42, .62 + .38 * h, -d[2] / l * dy / h * .42], k = Math.hypot(u[0], u[1], u[2]) || 1; this.up = [u[0] / k, u[1] / k, u[2] / k]; }
  begin(t: number, dt: number) { this.t = t; this.dt = dt; this.nS = this.nE = this.nB = this.nL = this.nD = this.nX = 0; this.marks.length = 0; this.rocks.length = 0; this.comets.length = 0; this.quiet = this.foeRim = 0; this.shake = this.white = this.sky = this.hole = this.ca = this.cold = 0; this.exposure = 1; }
  sprite(o: SpriteOpt) {
    if (this.nS >= MAXS || (o.op ?? 1) <= .004) return; const a = this.sA, i = this.nS * 20, ax = o.axis;
    this.sP[this.nS * 3] = o.p[0]; this.sP[this.nS * 3 + 1] = o.p[1]; this.sP[this.nS * 3 + 2] = o.p[2]; this.nS++;
    a[i] = o.p[0]; a[i + 1] = o.p[1]; a[i + 2] = o.p[2]; a[i + 3] = o.w; a[i + 4] = ax ? ax[0] : 0; a[i + 5] = ax ? ax[1] : 0; a[i + 6] = ax ? ax[2] : 0; a[i + 7] = o.h;
    a[i + 8] = o.sheet; a[i + 9] = o.frame; a[i + 10] = o.pal ?? 0; a[i + 11] = o.op ?? 1; a[i + 12] = o.heat ?? 1; a[i + 13] = o.erode ?? 0; a[i + 14] = o.seed ?? 0; a[i + 15] = o.rot ?? 0;
    a[i + 16] = o.smoke ?? 0; a[i + 17] = o.detail ?? 1; a[i + 18] = o.v ?? 1; a[i + 19] = o.soft ?? .3;
  }
  spark(o: SparkOpt) {
    const blocks = Math.max(1, Math.round((o.blocks ?? 1) * (o.mode === 2 ? 1 : this.detail))); if (this.nE >= MAXE || this.nB + blocks > MAXB) return;
    const e = this.emit, i = this.nE * 24, d = o.dir ?? [0, 1, 0], s = o.seg ?? [0, 0, 0];
    e[i] = o.p[0]; e[i + 1] = o.p[1]; e[i + 2] = o.p[2]; e[i + 3] = o.age; e[i + 4] = d[0]; e[i + 5] = d[1]; e[i + 6] = d[2]; e[i + 7] = o.spread ?? .5;
    e[i + 8] = o.speed ?? 5; e[i + 9] = o.life ?? 1; e[i + 10] = o.g ?? 5; e[i + 11] = o.drag ?? 1.2; e[i + 12] = o.size ?? .018; e[i + 13] = o.bright ?? 1; e[i + 14] = o.pal ?? 0; e[i + 15] = o.curl ?? .3;
    e[i + 16] = s[0]; e[i + 17] = s[1]; e[i + 18] = s[2]; e[i + 19] = o.mode ?? 0; e[i + 20] = o.window ?? 0; e[i + 21] = o.jitter ?? .1; e[i + 22] = o.stretch ?? 1; e[i + 23] = o.seed ?? 0;
    for (let k = 0; k < blocks; k++) { this.block[this.nB * 2] = this.nE; this.block[this.nB * 2 + 1] = k; this.nB++; } this.nE++;
  }
  light(p: V3, i: number, rad: number, pal = 0, col?: V3) { if (i <= .002) return; const c = col ?? LC[pal], l = this.lights[this.nL] ?? (this.lights[this.nL] = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, i: 0, rad: 0 }); l.x = p[0]; l.y = p[1]; l.z = p[2]; l.r = c[0]; l.g = c[1]; l.b = c[2]; l.i = i; l.rad = rad; this.nL++; }
  /** ground mark. type 0 scorch, 1 line, 2 crater, 3 running ring. char blackens, heat glows, crack opens molten seams, frost whitens. */
  decal(x: number, z: number, rx: number, rz: number, rot: number, type: number, char: number, heat: number, crack: number, frost = 0, seed = 0) {
    if (this.nD >= 256) return; const a = this.dA, i = this.nD++ * 12; a[i] = x; a[i + 1] = z; a[i + 2] = rx; a[i + 3] = rz; a[i + 4] = char; a[i + 5] = heat; a[i + 6] = crack; a[i + 7] = frost; a[i + 8] = type; a[i + 9] = seed; a[i + 10] = 0; a[i + 11] = rot;
  }
  distort(p: V3, w: number, h: number, k: number, mode: 0 | 1 = 1, seed = 0) { if (this.nX >= 256 || k <= .002) return; const a = this.xA, i = this.nX++ * 8; a[i] = p[0]; a[i + 1] = p[1]; a[i + 2] = p[2]; a[i + 3] = w; a[i + 4] = h; a[i + 5] = k; a[i + 6] = seed; a[i + 7] = mode; }
  rock(r: Rock) { if (this.rocks.length < 512) this.rocks.push(r); }
  mark(m: Mark) { if (this.marks.length < 192) this.marks.push(m); }
  r(seed: number, i: number) { return hash(seed, i); }
}
