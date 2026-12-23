import type { BuildData, Skill } from '../../contracts/schema';
import { PAL, SHEET, type Frame } from '../core/frame';
import { add, flick, h1, hash, lerp, norm, wob, type V3 } from '../core/math';
import type { Actors, Pose } from '../actors/actors';
import { patch, spiritFire } from '../fx/effects';
export interface Muster { skulls: number; solerai: number; hounds: number; arsonists: number; magus: number; demon: boolean; skill: (k: string) => Skill | undefined; }
const key = (s: Skill) => `${s.id} ${s.asset}`.toLowerCase();
/** Who is standing with her at this level. Read from the build data only. */
export function muster(data: BuildData, level: number): Muster {
  const refs = (ss: BuildData['stages']) => new Set(ss.flatMap((s) => [...s.bar.map((b) => b.skill), ...s.combo.map((c) => c.skill), ...s.spirit.used.map((u) => u.skill)])); const used = refs(data.stages), now = refs(data.stages.filter((s) => s.from <= level));
  const skill = (k: string) => data.skills.find((s) => key(s).includes(k)); const on = (k: string) => { const s = skill(k); return s && s.charLevel <= level && (now.has(s.id) || !used.has(s.id)) ? s : undefined; };
  const n = (s: Skill | undefined, d: number) => (s ? Math.max(1, Math.round(s.sim?.limit ?? s.sim?.count ?? d)) : 0);
  const st = data.stages.find((s) => level >= s.from && level <= s.to) ?? data.stages[data.stages.length - 1], ars = on('arsonist'), sol = on('solerai');
  return { solerai: sol ? Math.min(4, Math.ceil((sol.sim?.limit ?? 6) / 2)) : 0, skulls: Math.min(14, n(on('raging_spirit'), 8)), hounds: Math.min(5, n(on('hound'), 1)), arsonists: ars ? Math.min(8, st.spirit.used.find((u) => u.skill === ars.id)?.count ?? 0) : 0, magus: Math.min(2, n(on('magus'), 1)), demon: !!on('demon_form'), skill };
}
/** fire that belongs to a creature, placed on its sockets */
export function dress(f: Frame, A: Actors, p: Pose, t: number, seed: number, k = 1) {
  if ((p.ash ?? 0) > .25 || k <= 0) return;
  if (p.kind === 'hound') { const s = A.socket(p, 'spine_fire', [0, .95, -.1]), c = A.socket(p, 'chest_fire', [0, .8, .45]), tl = A.socket(p, 'tail_tip', [0, .9, -1.0]), m = A.socket(p, 'mouth', [0, .95, .9]); const run = p.clip === 'run' || p.clip === 'leap' ? 1 : 0, b: [number, number] = [-Math.sin(p.face) * .9 * run, -Math.cos(p.face) * .9 * run];
    for (let i = 0; i < 6; i++) { const u = i / 5, q: V3 = [lerp(c[0], s[0] + (s[0] - c[0]) * .7, u), s[1] - .10 - .05 * u, lerp(c[2], s[2] + (s[2] - c[2]) * .7, u)]; patch(f, q, (.60 - .05 * i) * (i % 2 ? .8 : 1) * k, t, { pal: PAL.legion, seed: seed + i, n: 1, light: 0, heat: 1.0, soft: .06, lean: b, h: 1.05 }); } patch(f, tl, .24 * k, t, { pal: PAL.legion, seed: seed + 7, n: 1, light: 0, soft: .05, lean: b }); patch(f, m, .13 * k, t, { pal: PAL.legion, seed: seed + 8, n: 1, light: 0, soft: .05, lean: b }); f.light([p.p[0], p.p[1] + 1.0, p.p[2]], 1.35 * k * flick(t, seed), 4.6, PAL.legion); if (run) f.spark({ p: s, age: t + 3, mode: 1, dir: norm([b[0], .5, b[1]]), spread: .2, speed: 3, life: .8, g: .5, drag: 1.2, size: .012, bright: 1, pal: PAL.legion, curl: .5, jitter: .5, blocks: 1, seed }); }
  else if (p.kind === 'skull') spiritFire(f, p.p, [Math.sin(p.face) * 3, 0, Math.cos(p.face) * 3], t, seed, k);
  else if (p.kind === 'arsonist') { const h = A.socket(p, 'bomb_socket', [.3, 1.2, .3]), sf = A.socket(p, 'skull_fire', [0, 1.7, 0]); patch(f, sf, .34 * k, t, { pal: PAL.legion, seed: seed + 5, n: 2, light: 0, soft: .05 }); patch(f, A.socket(p, 'wick', h), .15 * k, t, { pal: PAL.legion, seed, n: 1, light: 0, soft: .05 }); f.light(add(h, [0, .1, 0]), .6 * k * flick(t, seed), 2.9, PAL.legion); }
  else if (p.kind === 'magus') { const H = 3.0; for (const s of ['hand_l', 'hand_r']) patch(f, A.socket(p, s, [s === 'hand_l' ? .62 : -.62, 1.75, .45]), .36 * k, t, { pal: PAL.legion, seed: seed + (s === 'hand_l' ? 6 : 11), n: 2, light: 0, soft: .08 }); f.light([p.p[0], .35, p.p[2]], .9 * k, 2.6, PAL.legion); patch(f, A.socket(p, 'crown_fire', [0, H * .97, 0]), .42 * k, t, { pal: PAL.legion, seed: seed + 3, n: 2, light: 0, soft: .1 }); f.light([p.p[0], p.p[1] + 1.9, p.p[2]], 2.1 * k * flick(t, seed), 6.5, PAL.legion); f.spark({ p: [p.p[0], p.p[1] + 1, p.p[2]], age: t + 5, mode: 1, dir: [0, 1, 0], spread: .4, speed: 1.5, life: 1.8, g: -.8, drag: 1, size: .012, bright: .9, pal: PAL.legion, curl: .7, jitter: 1.3, blocks: 1, seed }); }
  else if (p.kind === 'demon') { for (let i = 0; i < 5; i++) patch(f, [p.p[0] + h1(seed, i) * .35, p.p[1] + .5 + i * .42, p.p[2] + h1(seed, i + 9) * .35], .55 * k, t, { seed: seed + i, n: 1, light: 0, soft: .1 }); f.light([p.p[0], 1.6, p.p[2]], 2.8 * k * flick(t, seed), 7, 0); }
  if ((p.burn ?? 0) > .15 && p.kind.startsWith('foe')) patch(f, [p.p[0], p.p[1] + .35, p.p[2]], .75 * p.burn! * (p.scale ?? 1), t, { seed, n: 2, light: .55, op: Math.min(1, p.burn! * 1.3), soft: .12, h: 1.25 });
}
/** The legion at rest behind and around her. */
/** sx narrows the fan to the space between the panels, ox moves it sideways (metres, + is right of her) */
export function formation(m: Muster, w: V3, face: number, t: number, sx = 1, ox = 0, low = 0): Pose[] {
  const out: Pose[] = [], R = (x0: number, z: number): V3 => { const x = x0 * sx + ox; return [w[0] + Math.cos(face) * x + Math.sin(face) * z, 0, w[2] - Math.sin(face) * x + Math.cos(face) * z]; };
  for (let i = 0; i < m.hounds; i++) { const s = i % 2 ? -1 : 1, k = Math.floor(i / 2); out.push({ kind: 'hound', p: R(s * (2.0 + k * 1.5) - .2, -.9 - k * 1.3), face: face + s * -.22 + .1 * wob(t * .3, i), clip: 'idle', t: t + i * 1.13, seed: i * .37, pal: PAL.legion }); }
  for (let i = 0; i < m.arsonists; i++) { const u = m.arsonists > 1 ? i / (m.arsonists - 1) - .5 : 0; out.push({ kind: 'arsonist', p: R(u * (3 + m.arsonists) + .5, -2.5 + Math.abs(u) * 1.3 - (i % 2) * .7), face: face + h1(3, i) * .25, clip: 'idle', t: t + i * .77, seed: i * .21, pal: PAL.legion, scale: .97 + .06 * hash(4, i) }); }
  for (let i = 0; i < m.magus; i++) out.push({ kind: 'magus', p: R(-2.0 - i * 3, -3.4), face: face + .12, clip: 'idle', t: t + 2, seed: .4, pal: PAL.legion });
  for (let i = 0; i < m.skulls; i++) { const a = t * (.55 + .12 * hash(5, i)) + i * 2.39996, r = 1.8 + 2.2 * hash(6, i), y = lerp(2.9 + 1.5 * hash(7, i), 2.45 + .75 * hash(7, i), low) + .22 * wob(t * .8, i); out.push({ kind: 'skull', p: [w[0] + Math.cos(a) * r * sx * lerp(1, .66, low) + ox, y, w[2] + Math.sin(a) * r * .7 - 2.8], face: -a, clip: 'idle', t: t + i, seed: i * .13, pal: PAL.legion, tilt: .1 }); }
  return out;
}
export const glowSprite = (f: Frame, p: V3, w: number, pal: number, heat = 1, op = 1) => f.sprite({ p, w, h: w, sheet: SHEET.glow, frame: 0, pal, heat, op });

/** Where the Spirits of Solerai drift while she rests. */
export function choir(n: number, w: V3, face: number, t: number, sx = 1, ox = 0): { p: V3; face: number }[] {
  const S: [number, number][] = [[1.45, -1.5], [-1.25, -2.0], [3.6, -2.3], [-3.7, -1.5]]; return S.slice(0, n).map(([x, z], i) => { const a = x * sx + ox + .22 * wob(t * .35, i + 40), b = z + .18 * wob(t * .3, i + 50); return { p: [w[0] + Math.cos(face) * a + Math.sin(face) * b, 0, w[2] - Math.sin(face) * a + Math.cos(face) * b], face: face + .25 * wob(t * .3, i + 60) }; });
}
