/** Every number that is OUR tuning (not PoE2 data) lives here. PoE2 skill numbers come from skill.sim in the build data. */
export const STEP = 1 / 60;
export const T = {
  size: 22,
  baseHit: 100,                 // damage of relDamage 1 at power.pack 0; arena units, not PoB numbers
  // player
  life: 100, lifeRegen: 1.6, killHeal: 0.16, speed: 5.6,
  castMove: 0.3,                // 1.0: moving while performing a spell is 70% slower
  dodgeTime: 0.42, dodgeDist: 4.4, dodgeInvuln: 0.36, dodgeRecover: 0.1,
  manaCover: 0.86, manaFactor: 1.6,
  // once Firestorm and Comet share the pool: the taught loop fits, Comet after Comet runs dry in about ten seconds
  lateCover: 0.72, lateFactor: 1.15,
  manaMin: 220, magusManaShare: 0.5, magusEvery: 2,
  castSpeed: (level: number) => 1.12 + 0.0058 * level, bufferTail: 0.35, castRange: 13,
  // fire. 1.0: 3 infusions, 20 s each, remnants wait 12 s. Wall damage added to shots is real but small.
  infusions: 3, infusionTime: 20, remnantTime: 12, remnantFly: 0.45, chargeMul: 1.12, wallHalfWidth: 0.75,
  curseMul: 1.3, curseDelay: 1.5, stormGrace: 1,                       // recasting a storm with more than this left is a mistake
  breathEvery: 1, breathArc: 0.65, breathLeash: 6,                      // Spirits of Solerai: seconds, half angle, metres from you
  igniteShare: 0.22, igniteTime: 4, igniteSpread: 0.12, igniteSpreadMul: 0.6,
  seedReach: 7, seedThreshold: 1.3, cometFall: 0.6, projectileRange: 17, projectileHit: 0.35, boltRadius: 1.15, ringRel: 0.45,
  // 1.0: 3% more spell damage per Demonflame stack, one a second up to 10; the drain curve is ours
  demonPerStack: 0.03, demonStacks: 10, demonDrain: 0.9, demonDrainPerStack: 0.95, demonFloor: 8,
  // foes
  // foe_b hovers at 1.6 m/s and its bolt leaves the lantern 0.70 s into the attack: both fixed by its model
  foeA: { hp: 95, r: 0.42, speed: 3.9, dmg: 2.4 }, foeB: { hp: 170, r: 0.5, speed: 1.6, dmg: 4, release: 0.7 }, ward: 0.5,
  capBase: 34, capPack: 46,     // most foes alive = capBase + capPack at full pack power, never above 80
  est: { storm: 0.95, shot: 0.72, curse: 1, magusWall: 1.6, skulls: 1.1, breath: 0.73 },            // how much of the paper damage lands on a moving boss (measured)
  peak: 180,                    // free mode reaches full density at three minutes
  boss: {
    r: 1.7, speed: 2.4, slam: 28, charge: 25, ring: 20, bolt: 8, seconds: 71, window: 5.2, exposed: 1.35,
    slamRadius: 3, ringRadius: 4.2, lane: 1.4, near: 6.2, patience: 1.6,  // metres and seconds: how close he wants to be, how long he walks before charging
    // Fixed by boss.glb: seconds of each clip, when it hits, and where the ram lands (measured from the clip, metres)
    clip: { slam: 2, slamHit: 1.03, chargeStart: 0.9, chargeSpeed: 6, chargeEnd: 1, phase: 2.6, phaseHit: 1.1, ram: 3.2, ramAhead: 3.25, ramRight: 0.35 },
  },
};
