export type V3 = [number, number, number];
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a || 1e-6)); return t * t * (3 - 2 * t); };
/** 0 -> 1 between a and b, holds, then back to 0 between c and d */
export const env = (x: number, a: number, b: number, c: number, d: number) => smooth(a, b, x) * (1 - smooth(c, d, x));
export const easeOut = (t: number, p = 3) => 1 - Math.pow(1 - clamp(t), p);
export const easeIn = (t: number, p = 3) => Math.pow(clamp(t), p);
export const easeIO = (t: number) => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
/** stateless hash: the same (seed, i) always gives the same number */
export const hash = (seed: number, i = 0) => { let h = (Math.imul(Math.floor(seed * 1000) | 0, 374761393) + Math.imul((i | 0) + 17, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** a small body's death: the clip starts from rest instead of at full speed, blended over a third of a second */
export const fallIn = (a: number) => ({ t: a < .24 ? a * a / .48 : a - .12, mix: 1 - smooth(0, .32, a) });
export const h1 = (seed: number, i = 0) => hash(seed, i) * 2 - 1;
const n1 = (x: number, s: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(h1(s, i), h1(s, i + 1), u); };
/** smooth 1D noise in -1..1 */
export const wob = (x: number, s = 1) => n1(x, s) * .65 + n1(x * 2.17 + 9, s + 3) * .35;
/** fire flicker around 1 */
export const flick = (t: number, s = 1) => 1 + .16 * wob(t * 7.3, s) + .10 * wob(t * 17, s + 5);
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const bez = (a: V3, b: V3, c: V3, t: number): V3 => mix3(mix3(a, b, t), mix3(b, c, t), t);
