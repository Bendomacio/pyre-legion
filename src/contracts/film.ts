/** Opening film: 28 bars at 96 BPM (beat 0.625 s, bar 2.5 s) = 70 s. OWNER: lead. Music, camera and VFX all hit these cues.
 *  The film IS the rotation: Living Bomb -> infusion -> Flame Wall -> Fireball + skulls -> legion -> infused Comet. */
export const BPM = 96, BAR = 2.5, FILM_LENGTH = 70;
export interface Cue { at: number; id: string; hit?: 1 | 2 | 3; caption?: string; }
export const CUES: Cue[] = [
  { at: 0,    id: 'ash',       caption: 'One ember left.' },          // dead altar, ash falling, witch kneeling, ember in palm
  { at: 10,   id: 'eyes' },                                            // eyes open in the dark, foes circle, heartbeat
  { at: 15,   id: 'plant',     caption: 'Plant it.' },                 // she sets the seed inside the first attacker
  { at: 20,   id: 'burst',     hit: 2 },                               // seed erupts, infusion streaks back to her hand
  { at: 22.5, id: 'wall',      hit: 2, caption: 'Raise the wall.' },   // flame wall sweeps and lights the arena for the first time
  { at: 30,   id: 'volley',    hit: 1, caption: 'Everything you burn joins you.' }, // fireballs through the wall, skulls tear out
  { at: 40,   id: 'legion',    hit: 2, caption: 'Let them run.' },     // hounds leap the wall, arsonists, magus rises behind her
  { at: 47.5, id: 'demon',     hit: 1 },
  { at: 50,   id: 'hush' },                                            // music drops to nothing, everyone looks up
  { at: 51.25,id: 'sky',       caption: 'Then drop the sky.' },        // clouds split, comet descends
  { at: 55,   id: 'impact',    hit: 3 },                               // white-out, shockwave
  { at: 58.75,id: 'aftermath' },                                       // embers rise, legion silhouettes behind her
  { at: 62.5, id: 'title',     hit: 1 },                               // PYRE LEGION
  { at: 67.5, id: 'handover' },                                        // camera settles at the altar, the fuse lights, UI fades in
];
