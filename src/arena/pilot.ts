import type { Vec2 } from '../contracts/app';
import type { Ent, Sim } from './index';
import type { Slot } from './kit';
import { crossing, segDist } from './grid';
import { T } from './tuning';
/** Plays through the same inputs a person has. skill 1 = showreel expert, about 0.4 = an ordinary player. */
export class Pilot {
  private next = 0; private look = 0; private spin = 1; private cursed = -9; private crowd = { x: 0, z: 6, n: 0, vx: 0, vz: 0 }; private aim: Vec2 = { x: 0, z: 6 }; private missed = new Set<object>();
  constructor(private s: Sim) {}
  reset() { this.next = 0.3; this.look = 0; this.spin = 1; this.cursed = -9; this.crowd = { x: 0, z: 6, n: 0, vx: 0, vz: 0 }; this.aim = { x: 0, z: 6 }; this.missed.clear(); }
  think(skill: number) { const s = this.s; if (s.player.dead) return; if (s.time >= this.look) { this.look = s.time + 0.12; this.survey(); } this.walk(skill); this.shoot(skill); }
  /** Densest point in range. A boss counts as a crowd. */
  private survey() {
    const s = this.s, p = s.player, c = this.crowd; let best = -99; c.n = 0;
    for (const f of s.foes) {
      if (f.dead) continue; const d = Math.hypot(f.x - p.x, f.z - p.z); if (d > T.castRange) continue; let n = 0, x = 0, z = 0, vx = 0, vz = 0;
      s.around(f.x, f.z, 2.4, (o) => { const w = o.kind === 'boss' ? 8 : 1; n += w; x += o.x * w; z += o.z * w; vx += o.vx * w; vz += o.vz * w; });
      const v = n - Math.max(0, d - 6) * 0.35 - Math.max(0, 3 - d); if (n && v > best) { best = v; c.x = x / n; c.z = z / n; c.n = n; c.vx = vx / n; c.vz = vz / n; }
    }
  }
  private walk(skill: number) {
    if (skill < 0) return this.s.steer({ x: 0, z: 0 });                // stands still: proves that dodging matters
    const s = this.s, p = s.player, c = this.crowd; let x = 0, z = 0, near = 0, roll: Vec2 | null = null;
    for (const f of s.foes) { if (f.dead) continue; const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz) || 0.1, reach = f.kind === 'boss' ? 5 : 4.2; if (d < reach) { const w = (reach - d) / reach / d; x += dx * w; z += dz * w; if (d < 1.6) near++; } }
    const m = Math.hypot(p.x, p.z); if (m > 7) { const k = ((m - 7) / 9) ** 1.5 * 2.4; x -= (p.x / m) * k; z -= (p.z / m) * k; }
    const cd = Math.hypot(c.x - p.x, c.z - p.z); if (c.n && cd > 9) { x += ((c.x - p.x) / cd) * 0.6; z += ((c.z - p.z) / cd) * 0.6; }
    if (m > 13) this.spin = x * -p.z + z * p.x >= 0 ? 1 : -1; x += (-p.z / (m + 3)) * 0.45 * this.spin; z += (p.x / (m + 3)) * 0.45 * this.spin;   // circle, never cornered
    for (const t of s.threat) {
      if (this.missed.has(t)) continue; const left = t.hits - s.time; if (skill < 1 && s.rand() < (1 - skill) * 0.006) { this.missed.add(t); continue; }
      const d = t.to ? segDist(p.x, p.z, t.at, t.to) : Math.hypot(p.x - t.at.x, p.z - t.at.z); if (d > t.radius + 0.9) continue;
      let ax = p.x - t.at.x, az = p.z - t.at.z; if (t.to) { const lx = t.to.x - t.at.x, lz = t.to.z - t.at.z, side = lx * az - lz * ax >= 0 ? 1 : -1; ax = -lz * side; az = lx * side; }
      if (Math.hypot(ax, az) < 0.05) { ax = -p.z || 1; az = p.x; } const n = Math.hypot(ax, az); x = (ax / n) * 3; z = (az / n) * 3; if (left < 0.22 && d < t.radius + 0.25) roll = { x: ax / n, z: az / n };
    }
    if (skill > 0.7) for (const b of s.shots) { if (b.side !== 'foe' || b.dmg <= 5) continue; const dx = p.x - b.x, dz = p.z - b.z, along = dx * b.dx + dz * b.dz; if (along > 0 && along < b.speed * 0.2 && Math.abs(dx * b.dz - dz * b.dx) < 0.75) roll ??= { x: b.dz, z: -b.dx }; }
    if (!roll && near >= (skill > 0.7 ? 4 : 7)) roll = { x, z };
    const l = Math.hypot(x, z); s.steer(l > 0.22 ? { x: x / l, z: z / l } : { x: 0, z: 0 });
    if (roll && s.canRoll && Math.hypot(roll.x, roll.z) > 0.01) { const n = Math.hypot(roll.x, roll.z), out = Math.hypot(p.x + (roll.x / n) * 4, p.z + (roll.z / n) * 4) > s.size + 1; s.rollTo(out ? { x: -p.x, z: -p.z } : roll); }
  }
  private tap(slot: Slot, to: Vec2) { this.aim = { x: to.x, z: to.z }; this.s.input(slot.key, to); this.s.release(slot.key); }
  private shoot(skill: number) {
    const s = this.s, k = s.kit, p = s.player, c = this.crowd, now = s.castingSlot, h = s.hud;
    if (now) { if (now.role !== 'wall' && now.role !== 'seed' && now.role !== 'projectile') { const to = this.lead(now, 1 - (h.casting?.t ?? 0)); this.aim.x += (to.x - this.aim.x) * 0.12; this.aim.z += (to.z - this.aim.z) * 0.12; s.setAim(this.aim); } this.next = Math.max(this.next, s.time + (1 - Math.max(0, skill)) * 0.25); return; }
    if (s.time < this.next || s.rolling || !c.n) return; this.next = s.time + 0.05;
    const boss = s.boss, dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 1, life = h.life / h.maxLife, ready = (q: Slot | null): q is Slot => !!q && s.ready(q);
    if (ready(k.demon) && (s.demonOn ? life < (h.mode === 'showreel' ? 0.5 : 0.65) : life > 0.85 && (boss ? s.exposed > 2 : c.n > 12))) return this.tap(k.demon, c);
    const worth = c.n >= 3 || !!boss, step = s.nextSlot(), rain = s.raining(), afford = (q: Slot, keep = 0) => s.ready(q) && h.mana >= q.mana + keep;
    let coming = s.remnants.length, mine = 0; for (const f of s.foes) if (f.seed > 0 && !f.dead) coming++; for (const w of s.walls) if (w.mine && w.life > 0.6) mine++;
    const crossed = s.walls.some((w) => w.life > 0.6 && crossing(p.x, p.z, p.x + (dx / d) * 16, p.z + (dz / d) * 16, w.a, w.b) >= 0), target = k.bomb ? this.sturdy() : null;
    const wall = (q: Slot) => { const w = Math.max(1.5, k.shot ? Math.min(3.2, d - 0.8) : boss ? d : Math.min(d - 0.8, 4 + mine)); this.tap(q, { x: p.x + (dx / d) * w, z: p.z + (dz / d) * w }); };
    // Curse the boss, blow the hound up in a crowd, keep ONE infused storm raining, then everything else.
    if (boss && k.curse && ready(k.curse) && boss.curse < 1 && s.time - this.cursed > 3) { this.cursed = s.time; return this.tap(k.curse, this.lead(k.curse, 1)); }
    if (!s.demonOn && ready(k.hound) && c.n >= 5) return this.tap(k.hound, c);
    const storm = k.storm, due = !!storm && rain <= storm.cast + 0.4, save = storm ? storm.mana : 0;               // a Comet is for spare mana: always keep the next storm
    if (storm && due && worth && h.infusions > 0) { if (afford(storm)) return this.tap(storm, this.lead(storm, 1)); }
    const spare = h.infusions - (storm && rain < 3 ? 1 : 0);
    if (step?.role === 'wall' && ready(step)) return wall(step);
    for (const q of k.spenders) if (q.role !== 'projectile' && q !== storm && worth && (spare > 0 || !k.bomb) && afford(q, save)) return this.tap(q, this.lead(q, 1));
    if (ready(k.bomb) && target && h.infusions + coming < (k.shot && k.spenders.includes(k.shot) ? 1 : h.maxInfusions)) return this.tap(k.bomb, target);
    if (ready(k.wall) && (k.shot ? !crossed : mine < (h.mana > h.maxMana * 0.35 ? 3 : 1))) return wall(k.wall);
    if (ready(k.shot)) {                                               // no infusion yet: shoot whoever carries the seed
      const carrier = h.infusions ? undefined : s.foes.find((f) => f.seed > 0 && !f.dead && Math.hypot(f.x - p.x, f.z - p.z) < T.castRange);
      return this.tap(k.shot, carrier ?? this.lead(k.shot, 1));
    }
    for (const q of k.slots) if (s.ready(q) && q.cast > 0 && q.role === 'nova') return this.tap(q, this.lead(q, 1));
  }
  /** Aim where the pack will be when the spell lands, not where it is now. Never past the player. */
  private lead(q: Slot, left: number): Vec2 {
    const c = this.crowd, p = this.s.player, d = Math.hypot(c.x - p.x, c.z - p.z), wait = q.cast * left + (q.role === 'comet' ? T.cometFall : q.role === 'storm' ? 1 : q.role === 'curse' ? this.s.kit.curseDelay : q.role === 'projectile' ? 0 : 0.2);
    const run = Math.hypot(c.vx, c.vz) * wait, k = run > 0.1 ? Math.min(1, Math.max(0, d - 1.5) / run) : 0; return { x: c.x + c.vx * wait * k, z: c.z + c.vz * wait * k };
  }
  private sturdy(): Ent | null { const c = this.crowd; let b: Ent | null = null, v = -1; this.s.around(c.x, c.z, 3.5, (f, d) => { if (f.seed > 0) return; const q = f.hp / (1 + d * 0.3); if (q > v) { v = q; b = f; } }); return b; }
}
