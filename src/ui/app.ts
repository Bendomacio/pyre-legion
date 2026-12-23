/** Shared context handed to every screen. */
import type { ArenaSim, StationId, World } from '../contracts/app';
import type { BuildData } from '../contracts/schema';
import type { Plan } from './plan';
export type Screen = Exclude<StationId, 'altar'>;
export type DialogId = 'help' | 'settings' | 'bonuses' | 'take' | 'sources';
export interface App {
  data: BuildData; plan: Plan; world: World; sim: ArenaSim | null;
  go(s: Screen): void; setLevel(l: number): void; companion(on: boolean): void; replayFilm(): void;
  showSkill(id: string | null): void; judge(text?: string): void; open(d: DialogId): void; notice(msg: string): void;
}
