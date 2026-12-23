/** Turns arena events into sound. Positions are heard from the witch: left and right pan, far is quieter and duller. */
import type { ArenaEvent, ArenaSim, Vec2 } from '../contracts/app';
import type { SfxOpts } from './index';
type Play = { sfx(id: string, o?: SfxOpts): void };
export function bindArena(audio: Play, sim: ArenaSim): () => void {
  let me: Vec2 = { x: 0, z: 0 };
  const boss = new Set<number>(), late = new Set<ReturnType<typeof setTimeout>>();
  const where = (p: Vec2, power = 1): SfxOpts => ({ pan: Math.max(-1, Math.min(1, (p.x - me.x) / 14)), distance: Math.hypot(p.x - me.x, p.z - me.z) * 0.6, power });
  const after = (s: number, f: () => void): void => { const h = setTimeout(() => { late.delete(h); f(); }, s * 1000); late.add(h); };
  const off = sim.on((e: ArenaEvent) => {
    const you = sim.entities.find(q => q.kind === 'witch' || q.kind === 'demon'); if (you) me = you;
    const mine = (by: number): boolean => by === you?.id;
    switch (e.t) {
      case 'cast':
        if (e.skill === 'living_bomb') audio.sfx('seed_plant', where(e.at));
        else if (e.skill === 'infernal_hound') audio.sfx('command', where(e.at));
        else if (e.skill === 'demon_magus' || !mine(e.by)) audio.sfx('magus_cast', where(e.at, 0.8));
        break;
      case 'wall': { const m = { x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 }; audio.sfx('wall_ignite', where(m)); audio.sfx('wall_loop', { ...where(m), duration: e.life }); break; }
      case 'projectile':
        if (e.charged) audio.sfx('fireball_charged', where(e.from)); else if (e.skill === 'skeletal_arsonist') audio.sfx('arsonist_throw', where(e.from));
        else audio.sfx('fireball_cast', where(e.from, e.small || !mine(e.by) ? 0.45 : 1));
        break;
      case 'explosion': {
        const o = where(e.at, Math.max(0.5, Math.min(1.8, e.radius / 3)));
        if (e.skill === 'comet') audio.sfx(e.infused ? 'comet_impact_infused' : 'comet_impact', o); else if (e.skill === 'living_bomb') audio.sfx('seed_burst', o);
        else if (e.skill === 'infernal_hound') audio.sfx('hound_explode', o); else audio.sfx('fireball_hit', o);
        break;
      }
      case 'comet': after(Math.max(0, e.fall - 1.5), () => audio.sfx('comet_incoming', where(e.at))); break;
      case 'storm': audio.sfx('storm_loop', { ...where(e.at, e.infused ? 1.4 : 1), duration: e.life }); break;
      case 'bolt': audio.sfx('storm_bolt', where(e.at)); break;
      case 'infusion': if (e.delta > 0) audio.sfx('infusion'); break;
      case 'spawn':
        if (e.kind === 'boss') { boss.add(e.id); audio.sfx('boss_roar', where(e.at)); } else if (e.kind === 'skull') audio.sfx('skull_shriek', where(e.at, 0.8)); else if (e.kind === 'hound') audio.sfx('hound_growl', where(e.at));
        break;
      case 'death': if (boss.delete(e.id)) audio.sfx('boss_roar', where(e.at)); else if (e.kind.startsWith('foe')) audio.sfx('foe_death', where(e.at)); break;
      case 'telegraph': audio.sfx('telegraph', { pan: where(e.at).pan }); break;
      case 'playerHit': audio.sfx('player_hurt', { power: Math.max(0.6, Math.min(1.5, e.amount / 12)) }); break;
      case 'demon': audio.sfx(e.on ? 'demon_on' : 'demon_off'); break;
      case 'end': audio.sfx(e.won ? 'ui_milestone' : 'ui_bad'); break;
    }
  });
  return () => { off(); for (const h of late) clearTimeout(h); late.clear(); };
}
