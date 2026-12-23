import { describe, expect, test } from 'vitest';
import type { ArenaEvent, ArenaMode } from '../contracts/app';
import type { BuildData, Skill, Stage } from '../contracts/schema';
import { data as real } from '../data';
import { createArena, Ent, type Sim } from './index';
import { T } from './tuning';

// Rules are tested on a fixed fixture so they keep holding when the lead changes build.json; survival runs on the real data.
const skill = (id: string, kind: Skill['kind'], key: string | null, sim: Skill['sim'], heat: Skill['heat'] = 'you'): Skill => ({ id, name: id, heat, kind, key, gemLevel: 1, charLevel: 1, hook: '', use: '', numbers: [], asset: id, sim, source: [] });
const skills = [
  skill('flame_wall', 'spell', 'Q', { castTime: 1, mana: 30, radius: 5, duration: 5, limit: 3, relDamage: 0.35, spawnsSpirits: 2 }),
  skill('living_bomb', 'spell', 'W', { castTime: 0.6, mana: 20, radius: 2.5, duration: 15, limit: 1, relDamage: 0.9, makesInfusion: true, spawnsSpirits: 1 }),
  skill('fireball', 'spell', 'LMB', { castTime: 1.2, mana: 25, radius: 1.7, projectileSpeed: 10.4, relDamage: 0.8, usesInfusion: true, spawnsSpirits: 2, infused: { note: 'ring of 12 firebolts' } }),
  skill('firestorm', 'spell', 'E', { castTime: 1.4, mana: 80, radius: 3, duration: 6, limit: 1, impactInterval: 0.2, relDamage: 0.5, usesInfusion: true, spawnsSpirits: 2, infused: { radius: 4.5, relDamage: 1, note: 'double bolts' } }),
  skill('comet', 'spell', 'R', { castTime: 2.4, mana: 100, radius: 2.8, relDamage: 4, usesInfusion: true, infused: { radius: 3.4, relDamage: 8 } }),
  skill('raging_spirits', 'buff', null, { limit: 10, duration: 5, count: 2, relDamage: 0.12 }, 'legion'),
  skill('infernal_hound', 'ascendancy', 'T', { limit: 3, radius: 2.5, relDamage: 2, cooldown: 6 }, 'legion'),
  skill('elemental_weakness', 'curse', 'G', { castTime: 0.7, mana: 60, radius: 3, duration: 8 }),
  skill('spirits_of_solerai', 'buff', null, { limit: 6, duration: 12, count: 1, relDamage: 0.3, radius: 1.8 }, 'legion'),
  skill('skeletal_arsonist', 'minion', null, { count: 3, relDamage: 0.3, radius: 1.6 }, 'legion'),
  skill('demon_magus', 'ascendancy', null, { count: 1, castTime: 1, relDamage: 0.25 }, 'legion'),
  skill('demon_form', 'ascendancy', 'F', { cooldown: 10 }),
];
const stage = { id: 's', from: 80, to: 100, act: '', title: '', mantra: '', now: [], watch: [], gear: [], treeOrder: [], ascendancy: [], spirit: { total: 100, used: [{ skill: 'raging_spirits', cost: 30 }] }, power: { pack: 100, boss: 100, defence: 100, minions: 100 },
  bar: skills.filter((s) => s.key).map((s) => ({ key: s.key!, skill: s.id, supports: [] })), combo: [{ key: 'W', skill: 'living_bomb', say: 'Plant the seed' }, { key: 'Q', skill: 'flame_wall', say: 'Raise the wall' }, { key: 'R', skill: 'comet', say: 'Drop the comet' }] } as Stage;
// A second stage lists every helper, so the first one, which does not, has none of them.
const full = { ...stage, id: 'full', bar: stage.bar.filter((b) => b.skill !== 'fireball' && b.skill !== 'infernal_hound'), spirit: { total: 300, used: [{ skill: 'raging_spirits', cost: 30 }, { skill: 'spirits_of_solerai', cost: 30 }, { skill: 'skeletal_arsonist', cost: 196, count: 4 }] },
  legion: [{ skill: 'demon_magus', supports: [], inside: 'flame_wall' }], combo: [{ key: 'W', skill: 'living_bomb', say: 'Plant the seed' }, { key: 'Q', skill: 'flame_wall', say: 'Raise the wall' }, { key: 'E', skill: 'firestorm', say: 'Rain fire' }, { key: 'R', skill: 'comet', say: 'Drop the comet' }] } as Stage;
const solo = { ...full, id: 'solo', legion: [], spirit: { total: 30, used: [{ skill: 'spirits_of_solerai', cost: 30 }] } } as Stage;
const fixture = { ...real, skills, stages: [stage, full] } as BuildData;

function lab(use: Stage = stage, mode: ArenaMode = 'boss') {
  const a = createArena({ ...fixture, stages: [...fixture.stages, use] }), log: ArenaEvent[] = []; a.on((e) => log.push(e)); a.start(mode, use, 5);
  // An empty floor: remove the boss and its spawner so each rule can be seen alone.
  if (mode === 'boss') { a.entities.splice(a.entities.indexOf(a.boss!), 1); a.foes.length = 0; a.boss = null; }
  const run = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) a.tick(1 / 60); };
  const foe = (x: number, z: number, hp = 1e6) => { const f = new Ent(9000 + a.foes.length, 'foe_a', x, z, hp); a.foes.push(f); a.entities.push(f); return f; };
  const tap = (k: string, x: number, z: number) => { a.press(k, { x, z }); a.release(k); };
  const of = <K extends ArenaEvent['t']>(t: K) => log.filter((e): e is Extract<ArenaEvent, { t: K }> => e.t === t);
  return { a, log, run, foe, tap, of };
}
const without = (...ids: string[]): Stage => ({ ...stage, bar: stage.bar.filter((b) => !ids.includes(b.skill)), spirit: { total: 0, used: [] } });

describe('flame wall', () => {
  test('charges shots that cross it, and only those', () => {
    const l = lab(); l.tap('Q', 0, 4); l.run(1.2); expect(l.of('wall')).toHaveLength(1);
    l.tap('LMB', 0, 12); l.run(2.6); expect(l.of('projectile').some((p) => p.charged)).toBe(true); expect(l.a.hud.score.wallPct).toBe(100);
    const n = l.log.length; l.tap('LMB', 0, -12); l.run(2.6); expect(l.log.slice(n).some((e) => e.t === 'projectile' && e.charged)).toBe(false); expect(l.a.hud.score.wallPct).toBe(50);
  });
  test('a shot passing beside the end of the wall is not charged', () => { const l = lab(); l.tap('Q', 0, 4); l.run(1.2); l.tap('LMB', 12, 4); l.run(2); expect(l.of('projectile').some((p) => p.charged)).toBe(false); });
  test('never more than three walls', () => { const l = lab(); let top = 0; for (let i = 0; i < 5; i++) { l.tap('Q', 0, 4); l.run(0.8); top = Math.max(top, l.a.walls.length); } expect(top).toBe(3); expect(l.of('wall').length).toBe(5); });
});

describe('infusions', () => {
  const seedAndPop = (l: ReturnType<typeof lab>, x: number, z: number) => { const f = l.foe(x, z, 50); f.speed = 0; l.tap('W', x, z); l.run(0.6); f.igniteT = 4; f.igniteDps = 4000; l.run(0.8); };
  test('a seed that dies gives one, and a big spell spends it', () => {
    const l = lab(); seedAndPop(l, 0, 6); expect(l.a.hud.infusions).toBe(1); expect(l.of('seed').map((s) => s.on)).toEqual([true, false]);
    l.tap('R', 0, 6); l.run(2.6); expect(l.a.hud.infusions).toBe(0); expect(l.of('comet')[0]).toMatchObject({ infused: true, radius: 3.4 }); expect(l.a.hud.score.infusedPct).toBe(100);
    l.tap('R', 0, 6); l.run(2.6); expect(l.of('comet')[1]).toMatchObject({ infused: false, radius: 2.8 }); expect(l.a.hud.score.infusedPct).toBe(50);
  });
  test('a tough foe pops from damage while alive', () => { const l = lab(without('infernal_hound')), f = l.foe(0, 6); f.speed = 0; l.tap('W', 0, 6); l.run(0.6); f.igniteT = 4; f.igniteDps = 900; l.run(1.5); expect(f.dead).toBe(false); expect(l.a.hud.infusions).toBe(1); });
  test('several foes can carry a seed at once, capped at three stored', () => {
    const l = lab(without('infernal_hound')); const fs = [-3, -1, 1, 3].map((x) => { const f = l.foe(x * 1.5, 7); f.speed = 0; return f; });
    for (const f of fs) { l.tap('W', f.x, f.z); l.run(0.5); } expect(fs.filter((f) => f.seed > 0)).toHaveLength(4);
    for (const f of fs) { f.igniteT = 4; f.igniteDps = 1e5; } l.run(1.5); expect(l.a.hud.infusions).toBe(T.infusions); expect(l.a.remnants).toHaveLength(1);
    l.tap('R', 0, 7); l.run(2.6); expect(l.a.hud.infusions).toBe(3);     // the fourth was waiting on the ground
  });
  test('infused fireball throws a ring of twelve, infused storm is wider with twice the bolts', () => {
    const l = lab(without('infernal_hound')); l.a.hud.infusions = 1; (l.a as unknown as { infusionLeft: number }).infusionLeft = 20; l.tap('LMB', 0, 8); l.run(3); expect(l.of('projectile').filter((p) => p.small)).toHaveLength(12);
    const bolts = (inf: number) => { const m = lab(); m.a.hud.infusions = inf; (m.a as unknown as { infusionLeft: number }).infusionLeft = 20; m.tap('E', 0, 5); m.run(8); return { n: m.of('bolt').length, r: m.of('storm')[0].radius }; };
    const plain = bolts(0), hot = bolts(1); expect(hot.r).toBe(4.5); expect(plain.r).toBe(3); expect(hot.n / plain.n).toBeGreaterThan(1.9); expect(hot.n / plain.n).toBeLessThan(2.1);
  });
  test('they fade after 20 seconds', () => { const l = lab(); seedAndPop(l, 0, 6); l.run(19); expect(l.a.hud.infusions).toBe(1); l.run(1.5); expect(l.a.hud.infusions).toBe(0); });
});

describe('legion', () => {
  test('spirits: at most two per cast, never above the total cap, none from Comet', () => {
    const l = lab(); l.tap('Q', 0, 4); l.run(0.8); expect(l.a.hud.spirits).toBe(2); let top = 0; for (let i = 0; i < 12; i++) { l.tap('Q', 0, 4); l.a.hud.mana = 999; l.run(0.75); top = Math.max(top, l.a.hud.spirits); } expect(top).toBeLessThanOrEqual(10);
    l.run(6); expect(l.a.hud.spirits).toBe(0); l.a.hud.mana = 999; l.tap('R', 0, 4); l.run(2.6); expect(l.of('comet')).toHaveLength(1); expect(l.a.hud.spirits).toBe(0);
  });
  test('hounds explode on command, then come back after the cooldown', () => {
    const l = lab(); const n = () => l.a.minions.filter((m) => m.kind === 'hound' && !m.dead).length; expect(n()).toBe(3); l.tap('T', 5, 5); l.run(1.6); expect(l.of('explosion').filter((e) => e.skill === 'infernal_hound')).toHaveLength(3); expect(n()).toBe(0); expect(l.a.hud.cooldowns.infernal_hound).toBeGreaterThan(3); l.run(7); expect(n()).toBe(3);
  });
});

describe('Spirits of Solerai', () => {
  test('one per fire cast, twelve seconds, capped, never from Comet or a curse', () => {
    const l = lab(solo); const n = () => l.a.entities.filter((e) => e.kind === 'solerai').length; l.tap('Q', 0, 4); l.run(0.8); expect(n()).toBe(1); l.tap('Q', 0, 4); l.run(0.8); expect(n()).toBe(2);
    l.a.hud.mana = 999; l.tap('R', 0, 4); l.run(2.7); l.tap('G', 0, 4); l.run(1); expect(l.of('comet')).toHaveLength(1); expect(n()).toBe(2); l.run(12); expect(n()).toBe(0);
    let top = 0; for (let i = 0; i < 12; i++) { l.a.hud.mana = 999; l.tap('Q', 0, 4); l.run(0.7); top = Math.max(top, n()); } expect(top).toBe(6);
  });
  test('breathes about once a second at the nearest foe, stays close, cannot be hurt', () => {
    const l = lab(solo), f = l.foe(0, 4); f.speed = 0; l.tap('Q', -9, 0); l.run(3); const from = l.of('damage').length; l.run(4); const hits = l.of('damage').slice(from).filter((d) => d.by === 'legion').length; expect(hits).toBeGreaterThanOrEqual(3); expect(hits).toBeLessThanOrEqual(5);
    const s = l.a.breathers[0]; expect(Math.hypot(s.x - l.a.player.x, s.z - l.a.player.z)).toBeLessThan(T.breathLeash + 2); expect(l.a.minions).not.toContain(s); expect(s.hp).toBe(1);
  });
  test('ignores foes far from you', () => { const l = lab(solo), f = l.foe(0, 12); f.speed = 0; l.tap('Q', -9, 0); l.run(4); expect(l.of('damage')).toHaveLength(0); });
});

describe('Demon Magus', () => {
  test('raises a Flame Wall about every two seconds near foes, and it feeds both kinds of spirit', () => {
    const l = lab(full), f = l.foe(0, 7); f.speed = 0; l.run(10); const walls = l.of('wall'); expect(walls.length).toBeGreaterThanOrEqual(4); expect(walls.length).toBeLessThanOrEqual(6); expect(l.a.hud.spirits).toBeGreaterThan(0); expect(l.a.breathers.length).toBeGreaterThan(0);
    for (const w of walls) expect(Math.hypot((w.a.x + w.b.x) / 2 - f.x, (w.a.z + w.b.z) / 2 - f.z)).toBeLessThan(3); const magus = l.a.minions.find((m) => m.kind === 'magus')!; expect(l.of('cast').every((c) => c.by === magus.id && c.skill === 'flame_wall')).toBe(true);
  });
  test('does nothing without foes', () => { const l = lab(full); l.run(5); expect(l.of('wall')).toHaveLength(0); });
  test('his walls never push out yours, and yours never push out his', () => {
    const l = lab(full), f = l.foe(0, 7); f.speed = 0; let mine = 0, his = 0; for (let i = 0; i < 9; i++) { l.a.hud.mana = 999; l.tap('Q', 3, 3); l.run(0.68); mine = Math.max(mine, l.a.walls.filter((w) => w.mine).length); his = Math.max(his, l.a.walls.filter((w) => !w.mine).length); if (i > 3) expect(l.a.walls.filter((w) => w.mine)).toHaveLength(3); } expect(mine).toBe(3); expect(his).toBeGreaterThan(1); expect(his).toBeLessThanOrEqual(3);
  });
  test('you pay half the mana of his casts', () => { const l = lab(full), f = l.foe(0, 7); f.speed = 0; l.a.kit.manaRegen = 0; const m = l.a.hud.mana; l.run(9); expect(m - l.a.hud.mana).toBeCloseTo(l.of('wall').length * 15, 5); });
});

describe('the boss matches his model', () => {
  const s = real.stages.at(-1)!, C = T.boss.clip;
  /** Runs a fight frame by frame and records what a renderer would see. The player stands still and cannot die. */
  const watch = (secs: number, hold: { x: number; z: number } | null = { x: 0, z: 0 }) => {
    const a = createArena(real), log: { e: ArenaEvent; at: number }[] = [], frames: { t: number; anim: string; x: number; z: number; face: number }[] = [], hits: number[] = []; a.on((e) => { log.push({ e, at: a.time }); });
    a.start('boss', s, 3); const h = a as unknown as { hitPlayer(n: number): boolean; pack(): void }; h.hitPlayer = (n) => { if (n > T.boss.bolt) hits.push(a.time); return true; }; h.pack = () => {};
    while (a.time < secs) { if (hold) { a.player.x = hold.x; a.player.z = hold.z; } a.tick(1 / 60); const b = a.boss; if (b) frames.push({ t: a.time, anim: b.anim, x: b.x, z: b.z, face: b.face }); } return { a, log, frames, hits, warns: log.filter((l) => l.e.t === 'telegraph') as { e: Extract<ArenaEvent, { t: 'telegraph' }>; at: number }[] };
  };
  test('every circle ends on the step its hit lands, 1.03 s into a two second slam, at the ram', () => {
    const w = watch(12), circles = w.warns.filter((x) => x.e.shape === 'circle'); expect(circles.length).toBeGreaterThanOrEqual(2);
    for (const c of circles) { expect(c.e.time).toBe(C.slamHit); expect(w.hits.some((t) => Math.abs(t - c.at - c.e.time) < 0.018)).toBe(true); const f = w.frames.find((q) => q.t >= c.at)!; expect(f.anim).toBe('attack'); expect(Math.hypot(c.e.at.x - f.x, c.e.at.z - f.z)).toBeCloseTo(Math.hypot(C.ramAhead, C.ramRight), 2);
      const during = w.frames.filter((q) => q.t > c.at && q.t < c.at + C.slam - 0.02); expect(during.every((q) => q.anim === 'attack' && q.x === f.x && q.z === f.z && q.face === f.face)).toBe(true); }
  });
  test('the charge winds up 0.9 s, runs at 6 m/s along its line, then rests one second', () => {
    const w = watch(9), l = w.warns.find((x) => x.e.shape === 'line')!; expect(l.e.time).toBe(C.chargeStart); const speed = (q: number) => { const i = w.frames.findIndex((f) => f.t >= q), a = w.frames[i - 1], b = w.frames[i]; return Math.hypot(b.x - a.x, b.z - a.z) * 60; };
    expect(speed(l.at + 0.5)).toBe(0); expect(speed(l.at + 1.1)).toBeCloseTo(6, 1); const run = w.frames.filter((f) => f.t > l.at + 0.5 && f.anim === 'command'), stop = run.at(-1)!.t; expect(run[0].t - l.at).toBeCloseTo(0.9, 1); expect(speed(stop + 0.1)).toBe(0); expect(speed(stop + 0.9)).toBe(0); expect(w.hits[0]).toBeGreaterThanOrEqual(l.at + 0.88);
  });
  test('phase two waits for the attack to finish, opens at 1.1 s of 2.6, and never cuts a warning short', () => {
    const w = watch(3), a = w.a; const b = a.boss!; (a as unknown as { hurt(f: Ent, n: number, you: boolean): void }).hurt(b, b.maxHp * 0.55, true); expect(b.hp).toBe(b.maxHp / 2);
    let start = 0; const from = w.log.length; while (a.time < 12 && !start) { a.tick(1 / 60); if (b.hp < b.maxHp / 2) start = a.time; } expect(start).toBeGreaterThan(0); for (const x of w.warns) expect(start).toBeGreaterThanOrEqual(x.at + x.e.time - 0.018);
    const burst = w.log.slice(from).find((x) => x.e.t === 'telegraph' && Math.abs(x.at - start) < 0.02)!; expect(burst.e).toMatchObject({ shape: 'circle', time: C.phaseHit }); const x = b.x; while (a.time < start + 2.5) { a.tick(1 / 60); expect(b.anim).toBe('idle'); expect(b.x).toBe(x); }
  });
});

test('foe_b hovers at 1.6 m/s and its bolt leaves 0.70 s into the attack', () => {
  const a = createArena(real), seen: number[] = []; let fast = 0; a.on((e) => { if (e.t === 'projectile' && e.skill === 'foe_bolt') { const f = a.foes.find((q) => q.id === e.by)!; expect(f.anim).toBe('cast'); seen.push(f.animT); } }); a.start('free', real.stages.at(-1)!, 2);
  const calm = a as unknown as { hitPlayer(): boolean }; calm.hitPlayer = () => false; for (let i = 0; i < 1800; i++) { a.tick(1 / 60); for (const f of a.foes) if (f.kind === 'foe_b' && !f.dead) fast = Math.max(fast, f.speed); }
  expect(seen.length).toBeGreaterThan(5); for (const t of seen) expect(Math.abs(t - 0.7)).toBeLessThan(0.018); expect(fast).toBeLessThan(1.7);
});
test('an infusion still in the air counts for a big spell started that moment', () => {
  const l = lab(solo), f = l.foe(0, 6, 50); f.speed = 0; l.tap('W', 0, 6); l.run(0.6); f.igniteT = 4; f.igniteDps = 1e5; for (let i = 0; i < 60 && !l.a.remnants.length; i++) l.a.tick(1 / 60); l.tap('R', 0, 6); l.run(2.6); expect(l.of('comet')[0].infused).toBe(true);
});
describe('boss events', () => {
  const C = T.boss.clip, s = real.stages.at(-1)!;
  test('each act is announced on the step it starts and lasts as long as it says', () => {
    const a = createArena(real), acts: { act: string; time: number; at: number }[] = [], lines: { at: number; time: number; run?: number }[] = [], moves: { t: number; v: number }[] = []; a.on((e) => { if (e.t === 'boss') acts.push({ act: e.act, time: e.time, at: a.time }); if (e.t === 'telegraph' && e.shape === 'line') lines.push({ at: a.time, time: e.time, run: e.run }); });
    const h = a as unknown as { hitPlayer(): boolean }; h.hitPlayer = () => false; a.autopilot = 1; a.start('boss', s, 4);
    while (a.hud.running && a.time < 120) { a.tick(1 / 60); const b = a.boss; if (b) moves.push({ t: a.time, v: Math.hypot(b.x - b.px, b.z - b.pz) * 60 }); }
    expect(new Set(acts.map((x) => x.act))).toEqual(new Set(['slam', 'ring', 'windup', 'run', 'recover', 'phase', 'exposed'])); expect(acts.filter((x) => x.act === 'phase')).toHaveLength(1);
    const fixed: Record<string, number> = { slam: C.slam, ring: C.slam, windup: C.chargeStart, recover: C.chargeEnd, phase: C.phase, exposed: T.boss.window }, step = 1 / 60 + 1e-6, speed = (x: { at: number; time: number }) => moves.filter((m) => m.t > x.at + step && m.t < x.at + x.time - step).map((m) => m.v);
    acts.forEach((x, i) => {
      const next = acts[i + 1]; if (fixed[x.act]) expect(x.time).toBe(fixed[x.act]);
      if (x.act === 'run') expect(speed(x).every((v) => Math.abs(v - C.chargeSpeed) < 0.01)).toBe(true); else expect(speed(x).every((v) => v === 0) || (x.act === 'exposed' && next?.act === 'phase')).toBe(true);
      if (!next) return; const gap = next.at - x.at - x.time; if (x.act === 'windup') expect(next.act).toBe('run'); if (x.act === 'run') expect(next.act).toBe('recover');
      if (x.act === 'windup' || x.act === 'run') expect(Math.abs(gap)).toBeLessThan(step); else if (!(x.act === 'exposed' && next.act === 'phase')) expect(gap).toBeGreaterThan(-step);
    });
    const winds = acts.filter((x) => x.act === 'windup'), runs = acts.filter((x) => x.act === 'run'); expect(lines).toHaveLength(winds.length); lines.forEach((l, i) => { expect(l.at).toBe(winds[i].at); expect(l.time).toBe(C.chargeStart); if (runs[i]) expect(l.run).toBeCloseTo(runs[i].time, 9); });
  });
  test('walls say who cast them', () => { const l = lab(full), f = l.foe(0, 7); f.speed = 0; l.tap('Q', 3, 3); l.run(6); const magus = l.a.minions.find((m) => m.kind === 'magus')!.id, by = new Set(l.of('wall').map((w) => w.by)); expect(by).toEqual(new Set([l.a.player.id, magus])); });
});
for (const s of real.stages.filter((q) => q.bar.some((b) => b.skill === 'comet'))) test(`Comet spam runs dry, the taught loop does not: ${s.id}`, () => {
  const play = (spam: boolean) => {
    const a = createArena(real), h = a as unknown as { hitPlayer(): boolean; hurt(): void }; h.hitPlayer = () => false; h.hurt = spam ? () => {} : h.hurt; if (!spam) a.autopilot = 1; const out: string[] = []; a.on((e) => { if (e.t === 'coach') out.push(e.msg); }); a.start('boss', s, 2);
    const key = s.bar.find((b) => b.skill === 'comet')!.key; let first = 0, blocked = 0, low = 0, n = 0; while (a.hud.running && a.time < 60) { if (spam) a.press(key, { x: 0, z: 6 }); a.tick(1 / 60); n++; if (a.hud.mana < a.hud.maxMana * 0.2) low++; if (spam && !a.hud.casting && a.hud.mana < 100) { blocked++; first ||= a.time; } } return { first, blocked: blocked / n, low: low / n, out };
  };
  const spam = play(true), taught = play(false); expect(spam.first).toBeGreaterThan(5); expect(spam.first).toBeLessThan(25); expect(spam.blocked).toBeGreaterThan(0.2); expect(spam.out).toContain('Out of mana. Raise walls'); expect(taught.low).toBeLessThan(0.2);
});

test('helper counts come from the stage', () => {
  const n = (s: Stage, kind: string) => lab(s).a.minions.filter((m) => m.kind === kind).length; expect(n(full, 'arsonist')).toBe(4); expect(n(full, 'magus')).toBe(1); expect(n(stage, 'arsonist')).toBe(0); expect(n(stage, 'hound')).toBe(3);
  for (const s of real.stages) { const a = createArena(real); a.start('boss', s, 1); const want = s.spirit.used.find((u) => u.skill === 'skeletal_arsonist')?.count ?? 0; expect(a.minions.filter((m) => m.kind === 'arsonist')).toHaveLength(want); expect(a.minions.filter((m) => m.kind === 'hound')).toHaveLength(s.bar.some((b) => b.skill === 'infernal_hound') ? 1 : 0); }
});
test('the curse takes hold after its delay and raises the damage taken', () => { const l = lab(solo), f = l.foe(0, 5); f.speed = 0; l.tap('G', 0, 5); l.run(0.6); l.run(1.2); expect(f.curse).toBeLessThanOrEqual(0); l.run(0.5); expect(f.curse).toBeGreaterThan(7); });

describe('storm discipline', () => {
  const give = (l: ReturnType<typeof lab>, n: number) => { l.a.hud.infusions = n; (l.a as unknown as { infusionLeft: number }).infusionLeft = 20; l.a.hud.mana = l.a.hud.maxMana; };
  test('recasting while it still rains is scolded, breaks the streak and costs grade; waiting is fine', () => {
    const late = lab(solo); give(late, 2); late.tap('E', 0, 5); late.run(6.2); late.tap('E', 0, 5); late.run(1); expect(late.of('storm')).toHaveLength(2); expect(late.of('coach').some((c) => /Storm still up/.test(c.msg))).toBe(false); expect(late.a.hud.grade).toBe(100);
    const l = lab(solo); give(l, 2); l.a.hud.combo.streak = 4; l.tap('E', 0, 5); l.run(2); l.tap('E', 0, 5); l.run(1); expect(l.of('coach').some((c) => !c.ok && /Storm still up/.test(c.msg))).toBe(true); expect(l.a.hud.combo.streak).toBe(0); expect(l.a.hud.grade).toBe(50);
  });
  test('while it rains the coach sends spare infusions into Comet and never asks for a missing key', () => {
    const l = lab(solo), keys = solo.bar.map((b) => b.key); give(l, 3); l.tap('E', 0, 5); l.run(1.2); l.a.hud.combo.index = 2; l.run(0.1); expect(l.a.hud.combo.next).toBe('R'); l.a.hud.infusions = 0; l.run(0.1); expect(l.a.hud.combo.next).toBe('W');
    const f = l.foe(0, 6); f.speed = 0; f.seed = 9; f.seedLeft = 1e9; l.run(0.1); expect(l.a.hud.combo.next).toBe('Q'); expect(keys).toContain(l.a.hud.combo.next!);
  });
});

describe('player', () => {
  test('cooldowns block a second use', () => { const l = lab(); l.tap('F', 0, 4); l.run(1); expect(l.a.demonOn).toBe(true); l.tap('F', 0, 4); l.run(0.5); expect(l.a.demonOn).toBe(false); l.tap('F', 0, 4); l.run(1); expect(l.of('demon')).toHaveLength(2); l.run(9.5); l.tap('F', 0, 4); l.run(0.2); expect(l.of('demon')).toHaveLength(3); });
  test('demon form drains faster the longer it lasts, and lets go before it kills', () => { const l = lab(); l.tap('F', 0, 4); l.run(2); const a = 100 - l.a.hud.life; l.run(6); const b = l.a.hud.life; l.run(2); expect(b - l.a.hud.life).toBeGreaterThan(a * 2); l.run(20); expect(l.a.demonOn).toBe(false); expect(l.a.hud.life).toBeGreaterThan(0); });
  test('a key pressed mid-cast is buffered', () => { const l = lab(); l.foe(0, 8); l.tap('Q', 0, 4); l.run(0.3); l.tap('W', 0, 8); l.run(1.2); expect(l.of('cast').map((c) => c.skill)).toEqual(['flame_wall', 'living_bomb']); });
  test('casting slows, rolling cancels the cast for free and dodges hits', () => {
    const l = lab(); l.a.move({ x: 1, z: 0 }); l.run(0.5); const x0 = l.a.player.x; l.run(0.3); const free = l.a.player.x - x0; l.tap('R', 9, 0); l.run(0.3); const x1 = l.a.player.x; l.run(0.3); expect((l.a.player.x - x1) / free).toBeLessThan(0.4);
    l.a.hud.mana = l.a.hud.maxMana; l.a.dodge({ x: -1, z: 0 }); l.run(0.1); const hit = (l.a as unknown as { hitPlayer(n: number): boolean }); expect(hit.hitPlayer(50)).toBe(false); expect(l.a.hud.casting).toBeNull(); l.run(3); expect(l.of('comet')).toHaveLength(0); expect(hit.hitPlayer(5)).toBe(true);
  });
  test('no mana, no spell', () => { const l = lab(); l.a.hud.mana = 5; l.tap('R', 0, 5); l.run(0.2); expect(l.of('cast')).toHaveLength(0); });
});

describe('learn mode', () => {
  test('walks through the combo, praises, and scolds only a wasted big spell', () => {
    const l = lab(stage, 'learn'), a = l.a; expect(a.hud.combo.next).toBe('W'); l.run(4); const f = a.foes.find((e) => !e.dead)!; l.tap('W', f.x, f.z); l.run(0.7); expect(a.hud.combo.next).toBe('Q');
    l.tap('R', 0, 5); l.run(2); expect(l.of('coach').some((c) => !c.ok)).toBe(true); expect(a.hud.combo).toMatchObject({ index: 1, streak: 0 });
    a.autopilot = 1; l.run(60); expect(a.hud.bestStreak).toBeGreaterThan(1); for (const c of l.of('coach')) expect(c.msg.split(' ').length).toBeLessThanOrEqual(6);
  });
});

test('same seed, same fight; another seed, another fight', () => {
  const play = (seed: number) => { const a = createArena(real), log: string[] = []; a.on((e) => log.push(JSON.stringify(e))); a.start('showreel', real.stages.at(-1)!, seed); for (let i = 0; i < 1800; i++) a.tick(i % 3 ? 1 / 60 : 1 / 45); return log.join(); };
  expect(play(7)).toBe(play(7)); expect(play(7)).not.toBe(play(8));
});
const finite = (a: Sim) => a.entities.every((e) => [e.x, e.z, e.px, e.pz, e.face, e.hp, e.animT, e.burning].every(Number.isFinite)) && [a.hud.mana, a.hud.life, a.hud.score.dps].every(Number.isFinite);
for (const s of real.stages) test(`showreel survives five minutes: ${s.id}`, () => {
  const a = createArena(real); let ended = false, bosses = 0; a.on((e) => { if (e.t === 'end') ended = true; if (e.t === 'death' && e.kind === 'boss') bosses++; }); a.start('showreel', s, 3); let low = 100;
  for (let i = 0; i < 18000; i++) { a.tick(1 / 60); low = Math.min(low, a.hud.life); if (i % 60 === 0) expect(finite(a)).toBe(true); }
  expect(ended).toBe(false); expect(a.hud.running).toBe(true); expect(low).toBeGreaterThan(5); expect(bosses).toBeGreaterThan(1); expect(a.hud.score.kills).toBeGreaterThan(300);
});
for (const s of real.stages) test(`an ordinary player beats the boss in fair time: ${s.id}`, () => {
  const a = createArena(real); let won: boolean | null = null; a.on((e) => { if (e.t === 'end') won = e.won; }); a.autopilot = 0.4; a.start('boss', s, 2); while (a.hud.running && a.time < 200) a.tick(1 / 60); expect(won).toBe(true); expect(a.time).toBeGreaterThan(50); expect(a.time).toBeLessThan(105);
});
for (const s of real.stages) test(`the Watch pilot needs about a minute, mana never runs dry, standing still loses: ${s.id}`, () => {
  const fight = (skill: number) => { const a = createArena(real); let won = false, dry = 0; const keys = new Set(s.bar.map((b) => b.key)), cheap = Math.min(...s.bar.map((b) => real.skills.find((q) => q.id === b.skill)?.sim.mana ?? 0).filter((m) => m > 0)); a.on((e) => { if (e.t === 'end') won = e.won; }); a.autopilot = skill; a.start('boss', s, 1); while (a.hud.running && a.time < 200) { a.tick(1 / 60); if (a.hud.mana < cheap) dry++; expect(a.hud.combo.next === null || keys.has(a.hud.combo.next)).toBe(true); } return { won, time: a.time, dry }; };
  const pro = fight(1); expect(pro.won).toBe(true); expect(pro.time).toBeGreaterThan(52); expect(pro.time).toBeLessThan(80); expect(pro.dry / (pro.time * 60)).toBeLessThan(0.02); expect(fight(-1).won).toBe(false);
});
test('unknown skills, empty stages and bad input never crash', () => {
  const odd = { ...stage, bar: [{ key: '1', skill: 'mystery', supports: [] }, { key: '2', skill: 'nope', supports: [] }, { key: '3', skill: 'hex', supports: [] }], combo: [{ key: '1', skill: 'mystery', say: 'Try it' }] } as Stage;
  const d = { ...fixture, skills: [...skills, skill('mystery', 'spell', '1', {}), skill('hex', 'curse', '3', { radius: 4 }), skill('imp', 'minion', null, {}, 'legion')], stages: [odd] } as BuildData;
  for (const st of [odd, { ...odd, bar: [], combo: [] }] as Stage[]) for (const mode of ['learn', 'free', 'boss', 'showreel'] as const) {
    const a = createArena(d); a.autopilot = 1; a.start(mode, st, 1); a.press('zzz', { x: NaN, z: 1 }); a.press('1', { x: NaN, z: NaN }); a.move({ x: NaN, z: 0 }); a.moveTo({ x: Infinity, z: 0 }); a.dodge({ x: NaN, z: NaN }); a.tick(NaN); a.tick(-1); a.tick(99); for (let i = 0; i < 1200; i++) a.tick(1 / 60); expect(finite(a)).toBe(true);
  }
});
test('a tick with 80 foes averages under 1 ms', () => {
  const a = createArena(real), inside = a as unknown as { hitPlayer(): boolean; spawnFoe(k: string, x: number, z: number): void }; inside.hitPlayer = () => false; a.start('free', real.stages.at(-1)!, 1); a.autopilot = 1;
  for (let i = 0; i < 80; i++) inside.spawnFoe(i % 6 ? 'foe_a' : 'foe_b', Math.sin(i) * (5 + (i % 10)), Math.cos(i) * (5 + (i % 10))); for (const f of a.foes) f.hp = 1e12;      // nobody dies, so the load is always the full 80
  const batch = () => { const t = performance.now(); for (let i = 0; i < 600; i++) a.tick(1 / 60); return (performance.now() - t) / 600; }; const best = Math.min(batch(), batch(), batch());   // best of three ignores a busy machine
  expect(a.foes.filter((f) => !f.dead)).toHaveLength(80); expect(best).toBeLessThan(1);
});
