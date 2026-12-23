/** Text sprites and collision-free label placement. */
import { ATLAS, type Renderer } from './renderer';

export interface LabelIn { id: number; x: number; y: number; r: number; w: number; h: number; slot: number; shown: boolean; side?: number; }   // side: -1 / 1 = prefers left / right
export interface Box { x: number; y: number; w: number; h: number; }
/** Places labels in the given order (most important first). Each takes the least cluttered spot round its node, or none.
 *  A label already on screen keeps its spot if it can, and needs less room to stay than to appear, so nothing flickers while zooming.
 *  `solid` boxes and `hard` points are never covered; `soft` points are avoided when there is a choice. `area` is the part of the canvas
 *  no panel covers. `rivals` are the named nodes: a name should not sit closer to somebody else's node than to its own. Returns slot per label, -1 = hidden. */
export function placeLabels(items: LabelIn[], solid: Box[], soft: ArrayLike<number>, area: Box, max: number, hard: ArrayLike<number> = [], rivals: ArrayLike<number> = []): number[] {
  const taken: Box[] = solid.slice(), out: number[] = []; let n = 0;
  for (const it of items) {
    let best = -1, cost = Infinity;
    if (n < max) for (let s = 0; s < SIDE.length; s++) {
      const b = slotBox(it, s), pad = it.shown ? 1 : 5;
      if (b.x < area.x + 6 || b.y < area.y + 6 || b.x + b.w > area.x + area.w - 6 || b.y + b.h > area.y + area.h - 6) continue;
      let c = s * 0.12 - (it.slot === s ? 1.6 : 0) + (it.side && SIDE[s] === -it.side ? 3 : 0);
      if (c >= cost) continue;
      if (taken.some(t => b.x < t.x + t.w + pad && b.x + b.w + pad > t.x && b.y < t.y + t.h + pad && b.y + b.h + pad > t.y)) continue;
      if (covers(b, hard, 4)) continue;
      const own = away(b, it.x, it.y) + (hard.length ? 1 : -1); let near = false;
      for (let i = 0; i < rivals.length && !near; i += 2) near = (rivals[i] !== it.x || rivals[i + 1] !== it.y) && away(b, rivals[i], rivals[i + 1]) < own;
      if (near) { if (hard.length) continue; c += 1.5; }
      for (let i = 0; i < soft.length; i += 2) if (soft[i] > b.x - 2 && soft[i] < b.x + b.w + 2 && soft[i + 1] > b.y - 2 && soft[i + 1] < b.y + b.h + 2) c += 1;
      if (c < cost) { cost = c; best = s; }
    }
    out.push(best);
    if (best >= 0) { taken.push(slotBox(it, best)); n++; }
  }
  return out;
}
/** True if any of the points [x, y, x, y, ...] lies in the box grown by `m`. */
export function covers(b: Box, pts: ArrayLike<number>, m: number): boolean {
  for (let i = 0; i < pts.length; i += 2) if (pts[i] > b.x - m && pts[i] < b.x + b.w + m && pts[i + 1] > b.y - m && pts[i + 1] < b.y + b.h + m) return true;
  return false;
}
const away = (b: Box, x: number, y: number): number => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
// right, left, below, above, four diagonals, then the first four again a little further out
const SIDE = [1, -1, 0, 0, 1, -1, 1, -1, 1, -1, 0, 0];
export function slotBox(it: LabelIn, s: number): Box {
  const g = it.r + (s > 7 ? 19 : 5), d = it.r * 0.9 + 5.2, { x, y, w, h } = it;
  if (s > 7) s -= 8;
  const px = [x + g, x - g - w, x - w / 2, x - w / 2, x + d, x - d - w, x + d, x - d - w][s];
  const py = [y - h / 2, y - h / 2, y + g, y - g - h, y + d, y + d, y - d - h, y - d - h][s];
  return { x: px, y: py, w, h };
}

export interface Sprite { x: number; y: number; w: number; h: number; pad: number; }   // atlas texels; pad = outline margin
export class Glyphs {
  private cv = document.createElement('canvas'); private ctx = this.cv.getContext('2d', { willReadFrequently: true })!;
  private map = new Map<string, Sprite>(); private cx = 0; private cy = 0; private row = 0;
  constructor(private r: Renderer) {}
  clear(): void { this.map.clear(); this.cx = this.cy = this.row = 0; }
  /** `font` is a CSS font with the size already in device px. */
  get(text: string, font: string, size: number, dpr: number): Sprite | null {
    const key = font + '|' + text, hit = this.map.get(key); if (hit) return hit;
    const { cv, ctx } = this, pad = Math.ceil(3 * dpr);
    ctx.font = font; const w = Math.ceil(ctx.measureText(text).width) + pad * 2, h = Math.ceil(size * 1.22) + pad * 2;
    if (w > ATLAS) return null;
    if (this.cx + w > ATLAS) { this.cx = 0; this.cy += this.row; this.row = 0; }
    if (this.cy + h > ATLAS) { this.clear(); }                   // full: start over; everything visible is redrawn next frame
    if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, w, h); ctx.font = font; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    const by = pad + size * 0.95;
    ctx.strokeStyle = '#0f0'; ctx.lineWidth = 3.6 * dpr; ctx.strokeText(text, pad, by);
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#f00'; ctx.fillText(text, pad, by);
    this.r.setGlyphs(this.cx, this.cy, cv, w, h);
    const s = { x: this.cx, y: this.cy, w, h, pad }; this.map.set(key, s);
    this.cx += w; this.row = Math.max(this.row, h); return s;
  }
}
