import type { Frame } from '../core/frame';
import type { Grade } from '../core/pipeline';
import type { Actors, Pose } from '../actors/actors';
import type { V3 } from '../core/math';
import type { Fx } from '../fx/effects';
export interface Cam { p: V3; l: V3; fov: number; roll?: number; focus?: number; ap?: number; /** 1: the lens is exact, solved for this window; the usual widening for narrow windows and panels is off */ raw?: number; }
export interface View { cam: Cam; poses: Pose[]; grade: Partial<Grade>; }
export interface Ctx { f: Frame; actors: Actors; }
export const play = (list: Fx[], f: Frame, t: number) => { for (const e of list) { const a = t - e.at; if (a >= 0 && a < e.dur) e.run(f, a); } };
/** Same, for lists that loop with period P: an effect started late in one loop is still visible at the start of the next. */
export const playLoop = (list: Fx[], f: Frame, t: number, P: number) => { const u = t % P, loops = Math.floor(t / P); for (const e of list) for (let k = 0; k <= Math.min(2, loops); k++) { const a = u - e.at + k * P; if (a >= 0 && a < e.dur) e.run(f, a); } };
