import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash, h1, TAU, type V3 } from '../core/math';
import { enhance } from './materials';
import { relicFrame } from './relics';
type G = T.BufferGeometry;
const M = new T.Matrix4(), E = new T.Euler(), Q = new T.Quaternion();
const at = (g: G, x: number, y: number, z: number, ry = 0, s: number | V3 = 1, rx = 0, rz = 0) => { M.compose(new T.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), typeof s === 'number' ? new T.Vector3(s, s, s) : new T.Vector3(...s)); return g.applyMatrix4(M); };
const clean = (g: G) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (k !== 'position') o.deleteAttribute(k); return o; };
/** roughen: push vertices by smooth noise so no edge is machine-straight */
const rough = (g: G, k: number, seed: number) => { const p = g.attributes.position; const n = (x: number, y: number, z: number, o: number) => Math.sin(x * 3.1 + y * 1.7 + seed + o) * .4 + Math.sin(y * 4.3 - z * 2.9 + seed * 2 + o) * .35 + Math.sin(z * 7.1 + x * 5.3 + o * 3) * .25; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + n(x, y, z, 0) * k, y + n(x, y, z, 2) * k * .6, z + n(x, y, z, 4) * k); } return g; };
const box = (w: number, h: number, d: number, seed: number, k = .035, seg = .55) => rough(clean(new T.BoxGeometry(w, h, d, Math.max(1, Math.round(w / seg)), Math.max(1, Math.round(h / seg)), Math.max(1, Math.round(d / seg)))), k, seed).translate(0, h / 2, 0);
function column(h: number, r: number, seed: number, broken: boolean): G {
  const g = new T.CylinderGeometry(r * .86, r, h, 28, Math.ceil(h * 2.2), false); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const a = Math.atan2(z, x), rr = Math.hypot(x, z); if (rr > .01) { const f = 1 - .07 * Math.pow(Math.abs(Math.sin(a * 7)), .6); x *= f; z *= f; } if (broken && y > h * .5 - .9) { const cut = h * .5 - .9 * (.5 + .5 * Math.sin(a * 2 + seed) * .8 + .25 * Math.sin(a * 5 + seed * 3)); if (y > cut) y = cut + (y - cut) * .12; } p.setXYZ(i, x, y + h / 2, z); }
  const drums: G[] = [rough(clean(g), .02, seed), box(r * 2.9, .32, r * 2.9, seed + 1), box(r * 2.5, .24, r * 2.5, seed + 2).translate(0, .32, 0)]; if (!broken) drums.push(box(r * 2.5, .28, r * 2.5, seed + 3).translate(0, h, 0), box(r * 3.1, .3, r * 3.1, seed + 4).translate(0, h + .28, 0)); return mergeGeometries(drums)!;
}
/** pointed gothic arch from stone wedges; `keep` lets part of it have fallen */
function arch(w: number, post: number, t: number, d: number, seed: number, keep = 1): G {
  const gs: G[] = [], R = w * .92, n = Math.max(7, Math.round(R * 1.5)); const top = Math.acos((R - w / 2) / R);
  for (const s of [-1, 1]) { const hh = s > 0 && keep < 1 ? post * (.35 + keep * .5) : post; let y = 0, i = 0; while (y < hh) { const b = .55 + hash(seed, i) * .35; gs.push(at(box(t * (1 + h1(seed, i + 9) * .05), Math.min(b, hh - y + .2), d * (1 + h1(seed, i + 3) * .05), seed + i), s * (w / 2 + t / 2) + h1(seed, i) * .02, y, 0, h1(seed, i + 5) * .02)); y += b; i++; }
    for (let k = 0; k < n; k++) { if (s > 0 && k / n > keep - .15 && keep < 1) break; if (s < 0 && keep < .55 && k / n > keep + .3) break; const a = (k + .5) / n * top; const cx = s * (w / 2 - R), rr = R + t / 2; const g = box(t, R * top / n * 1.03, d, seed + k * 3, .025).translate(0, -R * top / n * .5, 0); gs.push(at(g, cx + s * Math.cos(a) * rr, post + Math.sin(a) * rr, 0, 0, 1, 0, s * a)); } }
  return mergeGeometries(gs)!;
}
function ring(r: number, t: number, d: number, n: number, seed: number, a0 = 0, a1 = TAU): G { const gs: G[] = []; for (let i = 0; i < n; i++) { const a = a0 + (i + .5) / n * (a1 - a0); gs.push(at(box(t, r * (a1 - a0) / n * 1.05, d, seed + i, .02).translate(0, -r * (a1 - a0) / n * .5, 0), Math.cos(a) * r, Math.sin(a) * r, 0, 0, 1, 0, a)); } return mergeGeometries(gs)!; }
/** Gothic tower: tapering tiers, corner pinnacles on each, a tall fluted roof. Some have lost their crown. */
function spire(h: number, w: number, seed: number): G {
  const gs: G[] = [], T3 = [[.34, 1], [.24, .74], [.15, .52]] as const; let y = 0; const broken = hash(seed, 11) < .3;
  T3.forEach(([k, q], t) => { const hh = h * k, ww = w * q; if (broken && t === 2) { for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .4; gs.push(at(box(ww * .4, hh * (.3 + .9 * hash(seed, i + 30)), ww * .32, seed + i, .06, 4), Math.cos(a) * ww * .36, y, Math.sin(a) * ww * .36, a)); } return; } gs.push(at(box(ww, hh, ww, seed + t, .05, 4), 0, y, 0), at(box(ww * 1.12, hh * .05, ww * 1.12, seed + t, .03, 4), 0, y + hh * .95, 0)); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + TAU / 8, r = ww * .72; gs.push(at(box(ww * .15, hh * 1.04, ww * .15, seed + i, .03, 4), Math.cos(a) * r, y, Math.sin(a) * r)); if (hash(seed, t * 4 + i + 50) > .2) gs.push(at(clean(new T.ConeGeometry(ww * .11, hh * .55, 4, 1)), Math.cos(a) * r, y + hh * 1.30, Math.sin(a) * r, .785)); } y += hh; });
  if (!broken) { gs.push(at(clean(new T.ConeGeometry(w * .30, h * .5, 8, 1)), 0, y + h * .25, 0)); for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) { const u = (i + .5) / 5.5, a = k * TAU / 4, r = w * .30 * (1 - u) + .05; gs.push(at(clean(new T.ConeGeometry(w * .035, h * .035, 3, 1)), Math.cos(a) * r, y + h * .5 * u + h * .01, Math.sin(a) * r, 0, 1, 0, -Math.cos(a) * .7)); } }
  return mergeGeometries(gs)!; }
/** A bay of cathedral wall: laid stones, a pointed window torn open, a broken skyline. */
function bay(w: number, h: number, d: number, seed: number): G {
  const gs: G[] = [], ch = .62, ww = w * .24, sill = h * .28, spring = h * .60; const prof = (x: number) => h * (.62 + .38 * Math.sin(x * 1.1 + seed * 1.7) * .6 + .22 * Math.sin(x * 2.9 + seed));
  for (let r = 0; r * ch < h * 1.2; r++) { let x = -w / 2 - (r % 2 ? .45 : 0), i = 0; while (x < w / 2) { const L = .85 + .6 * hash(seed + r, i), cx = x + L / 2, cy = (r + .5) * ch; x += L; i++; if (cy > prof(cx) || cx > w / 2 + .3) continue; const half = cy < sill ? 0 : cy < spring ? ww : ww * Math.sqrt(Math.max(0, 1 - Math.pow((cy - spring) / (ww * 1.9), 1.5))); if (Math.abs(cx) < half) continue; if (cy > sill && Math.abs(cx) < ww + .5 && Math.min(prof(-ww - .7), prof(ww + .7)) < cy + ch) continue; if (hash(seed * 3 + r, i + 40) < .03) continue; gs.push(at(box(L * .985, ch * .985, d * (1 + h1(seed + r, i + 7) * .10), seed + r * 7 + i, .018, 1.2), cx, r * ch, h1(seed + r, i + 9) * .04)); } }
  for (const s of [-1, 1]) if (hash(seed, s + 5) > .3) gs.push(at(box(d * .9, h * .7, d * 1.9, seed + s, .05, .8), s * w * .5, 0, -.2)); return mergeGeometries(gs)!; }
/** Plain coursed masonry. */
function wall(w: number, h: number, d: number, seed: number, ch = .56): G { const gs: G[] = [box(w * .97, h * .98, d * .62, seed, .01, 2)]; for (let r = 0; r * ch < h - .01; r++) { let x = -w / 2 - (r % 2 ? .4 : 0), i = 0; while (x < w / 2) { const L = .7 + .6 * hash(seed + r, i); gs.push(at(box(L * .98, ch * .98, d * (1 + h1(seed + r, i + 7) * .16), seed + r * 7 + i, .018, .9), x + L / 2, r * ch, 0, h1(seed + r, i + 9) * .03)); x += L; i++; } } return mergeGeometries(gs)!; }
/** One unbroken jagged horizon instead of separate hills. */
function ridge(r: number, lo: number, hi: number, seed: number): G { const n = 420, pos: number[] = []; const hAt = (i: number) => { const a = (i % n) / n * TAU; let v = 0, k = 1; for (let o = 0; o < 5; o++) { const fr = Math.pow(2, o) * 5; v += (1 - Math.abs(Math.sin(a * fr + seed * (o + 1) + Math.sin(a * 3 + o) * 1.3))) * k; k *= .52; } return lo + (hi - lo) * Math.pow(v / 2.05, 2.2); }; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, h0 = hAt(i), h2 = hAt(i + 1), p0 = [Math.cos(a) * r, Math.sin(a) * r], p1 = [Math.cos(b) * r, Math.sin(b) * r]; pos.push(p0[0], -3, p0[1], p1[0], h2, p1[1], p1[0], -3, p1[1], p0[0], -3, p0[1], p0[0], h0, p0[1], p1[0], h2, p1[1]); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); return g; }
export const BRAZIERS: V3[] = Array.from({ length: 8 }, (_, i) => { const a = (i + .5) / 8 * TAU; return [Math.cos(a) * 23.4, 1.22, Math.sin(a) * 23.4] as V3; });
export const ALTAR: V3 = [0, 0, -31];
export const FORGE: V3 = [-31, 0, 4];
export function makeRuins() {
  const near: G[] = [], far: G[] = [], iron: G[] = [];
  // dais and altar
  const [ax, , az] = ALTAR;
  [[7.4, .34], [6.5, .34], [5.6, .34]].forEach(([r, h], i) => near.push(at(rough(clean(new T.CylinderGeometry(r, r + .08, h, 10, 2)), .03, i), ax, .17 + i * .34, az, .31)));
  near.push(at(box(2.7, .92, 1.25, 11, .02, .3), ax, 1.02, az - 1.4), at(box(3.1, .20, 1.55, 12, .02, .3), ax, 1.94, az - 1.4), at(box(3.2, .24, 1.6, 13, .02, .4), ax, 1.02, az - 1.4));
  // the great broken window behind the altar
  near.push(at(arch(7.6, 9.2, 1.25, 1.7, 3, .74), ax, 0, az - 7), at(arch(5.0, 7.2, .5, .8, 8, .9), ax, 0, az - 7), at(ring(1.75, .34, .5, 16, 5, .5, TAU * .93), ax - .1, 11.1, az - 7));
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + .3; near.push(at(box(.2, 1.6, .3, 40 + i, .01), ax - .1 + Math.cos(a) * .1, 11.1 + Math.sin(a) * .1, az - 7, 0, 1, 0, a - Math.PI / 2)); }
  for (const s of [-1, 1]) { near.push(at(arch(3.1, 5.6, .8, 1.2, 20 + s, s < 0 ? 1 : .45), ax + s * 7.4, 0, az - 6.6, -s * .16), at(bay(4.2, 8.5 - s, 1.3, 24 + s), ax + s * 11.6, 0, az - 6, -s * .25)); near.push(at(column(s < 0 ? 6.8 : 3.4, .55, 30 + s, s > 0), ax + s * 5.4, 0, az + 4.6)); }
  // colonnade around the floor
  for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * TAU, r = 25.4 + h1(4, i) * .7, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z < -19) continue; if (x < -21 && Math.abs(z - 4) < 7) continue; const k = hash(6, i);
    if (k < .42) near.push(at(arch(3.4, 4.6 + hash(7, i) * 1.4, .85, 1.1, i * 3.3, .4 + hash(9, i) * .6), x, 0, z, -a + Math.PI / 2)); else { near.push(at(column(3 + hash(8, i) * 5, .56, i, true), x, 0, z)); if (k > .75) near.push(at(clean(column(3.6, .5, i + 50, true)), x * 1.07, .45, z * 1.07, hash(3, i) * TAU, 1, Math.PI / 2 - .06)); } }
  for (let i = 0; i < 20; i++) { const a = (i + hash(12, i)) / 20 * TAU, r = 31 + hash(13, i) * 9, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z < -24 && Math.abs(x) < 14) continue; if (x < -20 && Math.abs(z - 4) < 9) continue; near.push(at(bay(4.4 + hash(14, i) * 3, 3.5 + hash(15, i) * 6.5, 1.0, i * 7 + 1), x, -.2, z, -a + Math.PI / 2 + h1(16, i) * .4, 1, h1(17, i) * .03, h1(18, i) * .04)); }
  // forge alcove (armoury)
  const [fx, , fz] = FORGE; near.push(at(arch(5.2, 3.6, .9, 2.6, 71, 1), fx - 2.6, 0, fz, Math.PI / 2), at(wall(11, 6.4, .9, 72), fx - 4.5, 0, fz, Math.PI / 2), at(bay(5.6, 6.2, 1.0, 73), fx - 1.6, 0, fz - 6.0, Math.PI / 2 + .1), at(bay(5.6, 5.2, 1.0, 76), fx - 1.6, 0, fz + 6.0, Math.PI / 2 - .1), at(wall(3.0, .62, 1.2, 75, .31), fx - 2.9, 0, fz, Math.PI / 2), at(box(3.3, .22, 1.5, 77, .025, .4), fx - 2.9, .62, fz, Math.PI / 2), at(box(.62, .55, .9, 78, .03, .3), fx - .9, 0, fz + .1), at(box(.42, .22, 1.25, 79, .012, .2), fx - .9, .55, fz + .1));
  // distant city of dead spires
  for (let i = 0; i < 64; i++) { const a = i / 64 * TAU + h1(21, i) * .06, r = 62 + hash(22, i) * 95, h = 12 + hash(23, i) * hash(24, i) * 62; if (Math.abs(Math.atan2(Math.sin(a + 1.9), Math.cos(a + 1.9))) < .13) continue; far.push(at(spire(h * 1.15, 2.4 + h * .085 + hash(25, i) * 1.8, i), Math.cos(a) * r, -1, Math.sin(a) * r, hash(26, i) * 3)); }
  far.push(ridge(205, 5, 44, 3), ridge(172, 2, 27, 8));
  // iron: braziers
  for (const [x, , z] of BRAZIERS) { iron.push(at(clean(new T.CylinderGeometry(.46, .22, .34, 10, 1, true)), x, 1.05, z), at(clean(new T.CylinderGeometry(.24, .2, .06, 10)), x, .88, z), at(clean(new T.CylinderGeometry(.05, .07, .9, 6)), x, .45, z)); for (let k = 0; k < 3; k++) { const a = k * TAU / 3; iron.push(at(clean(new T.CylinderGeometry(.03, .03, .7, 5)), x + Math.cos(a) * .18, .26, z + Math.sin(a) * .18, -a, 1, 0, .62)); } }
  iron.push(at(clean(new T.CylinderGeometry(.62, .34, .3, 14, 1, true)), ax, 2.28, az - 1.4));
  const fin = (g: G[], flat = false) => { let m = mergeGeometries(g)!; if (!flat) { m = mergeVertices(m, 1e-3); } m.computeVertexNormals(); return flat ? m : m.toNonIndexed(); };
  iron.push(...relicFrame().map((g) => at(clean(g), fx, 0, fz)));
  const crisp = (g: G[]) => { const m = mergeGeometries(g)!; m.computeVertexNormals(); return m; }; void fin;
  const stone = enhance(new T.MeshStandardMaterial({ color: 0x4a4644, roughness: .9 }), { rt: .35, triplanar: .27, rim: 1.5 }); const farM = new T.MeshStandardMaterial({ color: 0x14181d, roughness: 1, side: T.DoubleSide });
  const ironM = enhance(new T.MeshStandardMaterial({ color: 0x1b1817, roughness: .45, metalness: .85, side: T.DoubleSide }), { rt: .6, rim: 1.4 });
  const a = new T.Mesh(crisp(near), stone), b = new T.Mesh(crisp(far), farM), c = new T.Mesh(crisp(iron), ironM); a.castShadow = a.receiveShadow = true; c.castShadow = c.receiveShadow = true;
  // rubble
  const rg = rockGeo(3); const rub = new T.InstancedMesh(rg, stone, 520); const o = new T.Object3D(); for (let i = 0; i < 520; i++) { const ang = hash(41, i) * TAU, r = i < 90 ? 19.5 + hash(42, i) * 4 : 22.6 + Math.pow(hash(42, i), 1.4) * 26, s = (i < 90 ? .05 + hash(43, i) * .16 : .1 + Math.pow(hash(43, i), 3) * .95); let x = Math.cos(ang) * r, z = Math.sin(ang) * r; if (Math.hypot(x - ax, z - az) < 7.8 || Math.hypot(x - fx, z - fz) < 4) { x *= -1; z = Math.abs(z); } o.position.set(x, s * .22, z); o.rotation.set(hash(44, i) * 6, hash(45, i) * 6, hash(46, i) * 6); o.scale.set(s * (1 + hash(47, i)), s, s * (1 + hash(48, i) * .6)); o.updateMatrix(); rub.setMatrixAt(i, o.matrix); } rub.castShadow = rub.receiveShadow = true; rub.frustumCulled = false;
  const grp = new T.Group(); grp.add(a, b, c, rub); return grp;
}
export function rockGeo(seed: number): G { const g = clean(new T.IcosahedronGeometry(1, 2)); const p = g.attributes.position; const planes = Array.from({ length: 9 }, (_, i) => new T.Vector3(h1(seed, i), h1(seed, i + 20), h1(seed, i + 40)).normalize()); const v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const n of planes) { const d = v.dot(n) - .62; if (d > 0) v.addScaledVector(n, -d); } p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; }
