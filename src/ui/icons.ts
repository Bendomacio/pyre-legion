/**
 * One family, drawn by hand for this guide. 48 grid, solid cut-metal silhouettes.
 * Three tones only: body = currentColor, .c = hot core, .k = cut back to the plate.
 */
import { svg } from './dom';
import type { Skill } from '../contracts/schema';

const n = (v: number): string => String(Math.round(v * 10) / 10);
/** The house flame: one lean, one side lick. Everything that burns is built from it. */
const flame = (cx: number, by: number, w: number, ht: number, c = ''): string => {
  const x = (u: number) => n(cx + u * w), y = (v: number) => n(by - v * ht);
  return `<path ${c && `class="${c}"`} d="M${x(.04)} ${y(1)}C${x(.1)} ${y(.78)} ${x(.5)} ${y(.62)} ${x(.5)} ${y(.3)}C${x(.5)} ${y(.1)} ${x(.28)} ${y(0)} ${x(0)} ${y(0)}C${x(-.28)} ${y(0)} ${x(-.5)} ${y(.1)} ${x(-.5)} ${y(.32)}C${x(-.5)} ${y(.48)} ${x(-.38)} ${y(.55)} ${x(-.3)} ${y(.7)}C${x(-.24)} ${y(.58)} ${x(-.16)} ${y(.55)} ${x(-.1)} ${y(.54)}C${x(-.02)} ${y(.68)} ${x(-.06)} ${y(.86)} ${x(.04)} ${y(1)}Z"/>`;
};
const skull = (cx: number, cy: number, s: number): string => {
  const p = (x: number, y: number) => `${n(cx + x * s)} ${n(cy + y * s)}`;
  return `<path d="M${p(-10, -2)}C${p(-10, -9)} ${p(-5, -12)} ${p(0, -12)}C${p(5, -12)} ${p(10, -9)} ${p(10, -2)}L${p(9, 4)}L${p(6, 6)}L${p(6, 12)}L${p(-6, 12)}L${p(-6, 6)}L${p(-9, 4)}Z"/>`
    + `<path class="k" d="M${p(-7.5, -2)}L${p(-1.6, 0)}L${p(-3, 4)}L${p(-6.4, 3.4)}ZM${p(7.5, -2)}L${p(1.6, 0)}L${p(3, 4)}L${p(6.4, 3.4)}ZM${p(0, 3.6)}L${p(1.6, 7)}L${p(-1.6, 7)}ZM${p(-2.6, 9)}h${n(1.2 * s)}V${n(cy + 12.2 * s)}h${n(-1.2 * s)}ZM${p(1.4, 9)}h${n(1.2 * s)}V${n(cy + 12.2 * s)}h${n(-1.2 * s)}Z"/>`;
};
const A: Record<string, string> = {
  // --- your fire
  flame_wall: flame(24, 38, 17, 35) + flame(9.5, 38, 12, 23) + flame(38.5, 38, 12, 25) + flame(24.5, 38, 7.5, 17, 'c') + flame(10, 38, 5, 10, 'c') + flame(39, 38, 5, 11, 'c') + '<path d="M2 40h44l-3 5H5Z"/>',
  living_bomb: '<path d="M24 11l10 4 5 9-3 11-12 6-12-6-3-11 5-9Z"/><path class="c" d="M25 17l-5 8 5 1-3 9 9-11-6-1 3-6Z"/><path d="M24 1l3 7h-6ZM6 5l8 5-4 4ZM42 5l-8 5 4 4ZM1 27l6-3v6ZM47 27l-6-3v6ZM8 45l3-7 4 4ZM40 45l-3-7-4 4Z"/>',
  fireball: '<path d="M2 3C14 5 20 9 27 14C36 14 45 21 45 31C45 40 38 46 30 46C21 46 14 40 14 31C9 26 6 20 5 14C9 18 12 20 16 21C12 15 6 10 2 3Z"/><circle class="k" cx="30" cy="31" r="10.5"/><circle class="c" cx="30" cy="31" r="7.5"/>',
  firestorm: '<path d="M20 2l5 13c1 5-2 8-5.500 8S13 20 14 16ZM34 7l6 14c1 5-2 8.500-6 8.500S27 26 28 21.500ZM8 12l4.500 11c1 4-1.500 7-4.500 7S2.500 27 3 23.500Z"/><path class="c" d="M20 12l2 5c.4 2-1 3.500-2.400 3.500S17 19 17.400 17.300ZM34 18l2.600 5.500c.4 2-1 3.500-2.600 3.500s-3-1.500-2.700-3.300Z"/><path d="M24 33c12 0 21 2.500 21 6.500S36 46 24 46 3 43.500 3 39.500 12 33 24 33Z"/><path class="k" d="M24 36.500c8 0 14 1.200 14 3s-6 3-14 3-14-1.200-14-3 6-3 14-3Z"/>',
  comet: '<path d="M46 2L33 6l3-5L20 9 10 22l14 13 16-13 6-9-6 2Z"/><path class="k" d="M7 23l9-4 10 5 2 10-6 9-11 1-7-8Z"/><path d="M9 25l7-3 7.500 4 1.500 7.500-4.500 7-8.500.700L6 35Z"/><path class="c" d="M16 25l4 6-5 7-1-5-5-1 5-2ZM42 6L30 12l3 1-10 6 14-7-3-1Z"/>',
  demon_form: '<path d="M24 14l4-3C31 9 33 5 32 1c6 4 7 10 5 15l9-5c1 9-1 17-6 23l-5-3-3 9-8 7-8-7-3-9-5 3C3 28 1 20 2 11l9 5C9 11 10 5 16 1c-1 4 1 8 4 10Z"/><path class="c" d="M14 23l8 4-2 4-5-2ZM34 23l-8 4 2 4 5-2ZM20 37l4 2 4-2-4 6Z"/>',
  incinerate: '<path d="M2 20l10-3 4 3v9l-4 3-10-3ZM17 21c8-2 10-10 21-15-2 5-1 7 0 8 3-1 5-1 8 0-4 2-5 4-5 6 2 1 4 2 5 4-3 1-5 2-6 4 1 2 3 4 6 5-4 2-8 1-10 0 0 3 1 5 3 8C28 39 26 31 17 28Z"/><path class="c" d="M21 23.500c6 0 9-3 15-5-2 3-2 5 1 7-6 0-10 1-16 0Z"/>',
  solar_orb: '<circle cx="24" cy="24" r="12"/><path d="M24 1l4 8h-8ZM24 47l4-8h-8ZM1 24l8-4v8ZM47 24l-8-4v8ZM8 8l8 3-5 5ZM40 8l-3 8-5-5ZM8 40l3-8 5 5ZM40 40l-8-3 5-5Z"/><circle class="c" cx="24" cy="24" r="6.500"/>',
  curse: '<path d="M3 24C9 14 16 10 24 10s15 4 21 14C39 34 32 38 24 38S9 34 3 24Z"/><circle class="k" cx="24" cy="24" r="9.500"/><path class="c" d="M24 16l4 8-4 8-4-8Z"/><path d="M23 1h2v6h-2ZM10 5l5 5-2 1ZM38 5l-5 5 2 1ZM22 40h4l-2 8Z"/>',
  elemental_weakness: '<path d="M22 2L5 8v14c0 11 7 18 15 23l3-10-6-7 7-8-5-7ZM27 2l-3 11 5 7-7 8 6 7-3 11c10-5 18-12 18-24V8Z"/><path class="c" d="M31 14l7-2v8l-5 2ZM10 13l5-2 1 6-5 3ZM30 31l5-5c-1 5-3 8-6 11Z"/>',
  frost: '<path d="M22 1h4v10l6-5 2 3-8 7v5l5-2 3-10 4 1-2 8 9-4 2 4-9 4 8 3-2 4-10-4-4 2 4 3 11-1v4l-8 1 4 8-4 2-4-9-3 8-4-1 2-11-5-3v9l6 7-3 3-5-6h-1l-5 6-3-3 7-7v-9l-5 3 2 11-4 1-3-8-4 9-4-2 4-8-8-1v-4l11 1 4-3-4-2L4 27l-2-4 8-3-9-4 2-4 9 4-2-8 4-1 3 10 5 2v-5l-8-7 2-3 6 5Z"/>',
  // --- the legion
  raging_spirits: flame(24, 46, 40, 45) + `<g transform="translate(0 1)"><path class="k" d="M11 28c0-8 5-13 13-13s13 5 13 13l-2 8-3 2v7H16v-7l-3-2Z"/>${skull(24, 30, .95)}</g>`,
  infernal_hound: '<path d="M4 47C4 36 6 28 11 22L8 5l9 8c3-1 6-2 9-1l4-6 2 9 12 9 3 5-2 4-12-1 9 5-3 4-13-3-3 10Z"/><path class="k" d="M24 20l7 1-3 4ZM42 27l2 2-3 .500Z"/><path class="c" d="M25.500 20.800l4 .600-2 2ZM31 32l3 1-1 3ZM36 33l2.500 1-1.500 2.500Z"/>' ,
  skeletal_arsonist: skull(16, 17, 1.12) + '<path class="k" d="M20 33c0-8 6-14 13-14s14 6 14 14-6 14-14 14-13-6-13-14Z"/><circle cx="34" cy="35" r="10.500"/><path d="M36 21l5-3 2 4-4 5Z"/><path class="c" d="M43 9l1.500 5 3.500 1-3 3-2 5-2.500-5-4-2 4.500-2ZM30 30l5-1-4 6-3 1Z"/>',
  demon_magus: '<path d="M24 9c5 0 8 3 9 7l8 27-8 4-9-3-9 3-8-4 8-27c1-4 4-7 9-7Z"/><path d="M16 15C8 15 4 9 5 1c3 5 7 8 14 9ZM32 15c8 0 12-6 11-14-3 5-7 8-14 9Z"/><path class="k" d="M24 15c5 0 7 4 7 9l-7 8-7-8c0-5 2-9 7-9Z"/><path class="c" d="M18.500 21.500l4.500 2-1.500 2.500-3-1.500ZM29.500 21.500l-4.500 2 1.500 2.500 3-1.500Z"/>' + flame(24, 44, 8, 11, 'c'),
  spirits_of_solerai: '<path d="M24 0l2.500 6h-5ZM10 5l5.500 4-4 3.500ZM38 5l-5.500 4 4 3.500ZM2 17l7 1-2 4.500ZM46 17l-7 1 2 4.500Z"/><path fill-rule="evenodd" d="M24 7a14 14 0 0 1 14 14c0 3-1 6-2.500 8l-3-2A10.500 10.500 0 1 0 15.500 27l-3 2A14 14 0 0 1 24 7Z"/><path d="M24 13c5 0 8 4 8 9 0 3 1 5 5 8-3 1-5 1-7 0 0 6-1 12-8 18 1-5 0-7-2-9s-3-5-2-9c-2 1-4 1-7 0 4-3 5-5 5-8 0-5 3-9 8-9Z"/><path class="k" d="M24 16.500c3 0 4.500 2.500 4.500 5.500S27 28 24 29c-3-1-4.500-4-4.500-7s1.500-5.500 4.500-5.500Z"/><path class="c" d="M20.800 20.500l2.500 1.200-.8 1.500-1.700-.8ZM27.200 20.500l-2.500 1.200.8 1.500 1.700-.8ZM24 24.500l1.600 2-1.600 2-1.600-2Z"/>',
  skeleton: skull(24, 25, 1.75),
  frost_mage: skull(24, 28, 1.3) + '<path class="c" d="M24 1l3 5-3 6-3-6ZM10 6l4 3 0 6-5-3ZM38 6l-4 3 0 6 5-3Z"/>',
  // --- kinds, used when a skill has no drawing of its own
  spell: flame(24, 46, 34, 44) + flame(24.500, 46, 16, 23, 'c'),
  minion: skull(24, 25, 1.75),
  command: '<path d="M8 2h5v44H8Z"/><path d="M15 5l28 3-8 9 8 9-28 3Z"/><path class="c" d="M18 14l9 3-9 4Z"/>',
  buff: '<path d="M24 2l18 7v13c0 12-7 20-18 24C13 42 6 34 6 22V9Z"/><path class="k" d="M24 7l13 5v10c0 9-5 15-13 19-8-4-13-10-13-19V12Z"/>' + flame(24, 36, 16, 25),
  meta: '<path d="M20 1h8l1 6 5 2 5-3 5 5-3 5 2 5 5 1v8l-5 1-2 5 3 5-5 5-5-3-5 2-1 5h-8l-1-5-5-2-5 3-5-5 3-5-2-5-5-1v-8l5-1 2-5-3-5 5-5 5 3 5-2Z"/><circle class="k" cx="24" cy="25" r="11"/><path class="c" d="M24 16l7 9-7 9-7-9Z"/>',
  ascendancy: '<path d="M24 47L6 28l5-6L4 3l14 11 6-3 6 3L44 3l-7 19 5 6Z"/><path class="c" d="M13 26l8 3-3 4ZM35 26l-8 3 3 4Z"/>',
  // --- gear
  staff: '<path d="M27 19l5 4L9 47l-5-4Z"/><path d="M28 1c9 0 16 6 17 14-3-2-5-3-8-2 3 2 5 6 4 11-6 1-13-1-17-6S19 6 28 1Z"/><circle class="c" cx="32" cy="14" r="4.500"/>',
  wand: '<path d="M6 47l-5-5 23-24 6 6Z"/><path d="M26 10l4 6 7 5c4-2 8-7 9-19-11 2-17 4-20 8Z"/><path class="c" d="M41 7l-7 5-2 3 1 1 3-2Z"/>',
  sceptre: '<path d="M21 24h6v23h-6Z"/><path d="M24 1l6 6 9-2-2 9 6 5-8 4-4 6H17l-4-6-8-4 6-5L9 5l9 2Z"/><path class="c" d="M24 9l5 7-5 7-5-7Z"/>',
  focus: '<circle cx="24" cy="17" r="13"/><path d="M6 14c0 14 6 21 14 24l-4 9h16l-4-9c8-3 14-10 14-24l-4 6c-2 8-7 12-14 12S12 28 10 20Z"/><path class="c" d="M24 8l6 9-6 9-6-9Z"/>',
  shield: '<path d="M24 1l19 7v14c0 12-8 20-19 25C13 42 5 34 5 22V8Z"/><path class="k" d="M22 8h4v32h-4ZM10 18h28v4H10Z"/>',
  helmet: '<path d="M24 1c12 0 19 8 19 21l-2 21-10 4V31l5-6-9 1-3 4-3-4-9-1 5 6v16L7 43 5 22C5 9 12 1 24 1Z"/><path class="c" d="M22.500 4h3l1 14-2.500 3-2.500-3Z"/>',
  body: '<path d="M15 3l9 6 9-6 13 8-4 13-6-2v22l-12 3-12-3V22l-6 2L2 11Z"/><path class="k" d="M22.700 15h2.600v28h-2.600Z"/><path class="c" d="M24 14l5 5-5 6-5-6Z"/>',
  gloves: '<path d="M12 47V34L4 25l3-5 6 5V7l5-1 1 14V2h5l1 18 2-16 5 1-1 16 3-11 5 1-3 20-3 7v9Z"/><path class="k" d="M12 38h21v3H12Z"/>',
  boots: '<path d="M12 2h17v24l14 8c3 2 3 5 3 8H12c-2-8-3-15-1-22Z"/><path class="k" d="M11 10h18v3H11ZM12 36h33v2.600H12Z"/>',
  belt: '<path d="M1 16h46v16H1Z"/><path class="k" d="M13 12h22v24H13Z"/><path d="M15 14h18v20H15Z"/><path class="c" d="M24 17l6 7-6 7-6-7Z"/>',
  amulet: '<path d="M4 1h5c1 12 6 19 15 19S38 13 39 1h5c-1 13-6 21-15 24h-10C10 22 5 14 4 1Z"/><path d="M24 21l11 12-11 14-11-14Z"/><path class="c" d="M24 27l5.500 6-5.500 7-5.500-7Z"/>',
  ring: '<path d="M24 16c10 0 17 7 17 15.500S34 47 24 47 7 40 7 31.500 14 16 24 16Z"/><path class="k" d="M24 22c6 0 11 4 11 9.500S30 41 24 41s-11-4-11-9.500S18 22 24 22Z"/><path d="M17 1h14l6 8-13 13L11 9Z"/><path class="c" d="M19.500 5h9l3 4.500-7.500 7.500-7.500-7.500Z"/>',
  charm: '<path d="M22 1h4v7h-4Z"/><path d="M24 7l14 9-3 21-11 10-11-10-3-21Z"/><path class="c" d="M24 14l5 11-5 13-5-13Z"/>',
  jewel: '<path d="M14 5h20l12 14-22 26L2 19Z"/><path class="k" d="M2 18h44v2H2Z"/><path class="c" d="M17 21h14l-7 18Z"/>',
  flask: '<path d="M18 1h12v5l-2 2v8c8 3 13 9 13 16 0 9-7 15-17 15S7 41 7 32c0-7 5-13 13-16V8l-2-2Z"/><path class="c" d="M12 30c8-4 16 4 24 0 1 7-4 12-12 12S11 37 12 30Z"/>',
  // --- gems and rewards
  gem_skill: '<path d="M24 1l18 12v22L24 47 6 35V13Z"/><path class="k" d="M24 6.500L38 16v16L24 41.500 10 32V16Z"/><path class="c" d="M24 11l10 7v12l-10 7-10-7V18Z"/>',
  gem_support: '<path d="M24 3l21 21-21 21L3 24Z"/><path class="k" d="M24 10l14 14-14 14-14-14Z"/><path class="c" d="M24 15l9 9-9 9-9-9Z"/>',
  gem_spirit: '<g transform="rotate(180 24 24)"><path d="M24 1c9 0 15 7 15 16 0 11-8 18-15 30C17 35 9 28 9 17 9 8 15 1 24 1Z"/><path class="k" d="M24 7c6 0 9 4 9 10 0 7-5 12-9 19-4-7-9-12-9-19 0-6 3-10 9-10Z"/><path class="c" d="M24 11c3 0 5 3 5 6 0 4-3 7-5 11-2-4-5-7-5-11 0-3 2-6 5-6Z"/></g>',
  bonus: '<path d="M24 1l7 14 16 2-12 11 3 17-14-8-14 8 3-17L1 17l16-2Z"/><path class="c" d="M24 12l4 8 8 1-6 6 1 8-7-4-7 4 1-8-6-6 8-1Z"/>',
  boss: '<path d="M4 3l10 8 10-5 10 5L44 3l-4 17 3 9-8 6v8l-11 4-11-4v-8l-8-6 3-9Z"/><path class="k" d="M11 21l9 4-2 6-7-3ZM37 21l-9 4 2 6 7-3ZM24 31l2 4h-4ZM18 39h2.500v5H18ZM22.700 39h2.600v6h-2.600ZM27.500 39H30v5h-2.500Z"/>',
  danger: '<path d="M24 2l23 42H1Z"/><path class="k" d="M21 16h6l-1 15h-4ZM21.500 34h5v5h-5Z"/>',
  // --- controls
  ascent: '<path d="M2 45C8 32 14 38 20 30s2-12 9-14l3 4c-6 2-4 8-9 15S12 42 7 47Z"/>' + flame(35, 24, 17, 23),
  arena: '<path d="M8 1l3 9 12 12 2 2-3 3-14-14-7-5ZM40 1l-3 9-23 24 5 5-4 3-4-3-6 6-4-4 6-6-3-4 3-4 5 5L31 9l9-8Z"/><path d="M28 27l9 8 3-3 3 4-3 3 6 6-4 4-6-6-3 3-4-3 3-4-7-8Z"/>',
  tree: '<path d="M23 24h2v22h-2ZM22.500 25L9 14l1.500-1.500L24 23ZM25.500 25L39 14l-1.500-1.500L24 23ZM23 4h2v20h-2ZM11 33l13-3v2l-13 3ZM37 33l-13-3v2l13 3Z"/><circle cx="24" cy="24" r="6"/><circle cx="24" cy="6" r="5"/><circle cx="9" cy="13" r="5"/><circle cx="39" cy="13" r="5"/><circle cx="9" cy="34" r="4"/><circle cx="39" cy="34" r="4"/><circle class="c" cx="24" cy="24" r="2.800"/>',
  armoury: '<path d="M1 13h12v-3h34v6c-8 1-13 4-14 10h-3v7h8v8H11v-8h8v-7C10 26 3 21 1 13Z"/>',
  companion: '<path d="M2 5h32v7h-4V9H6v19h17v4h-3v5h5v4H9v-4h6v-5H2Z"/><path d="M27 15h19v31H27Z"/><path class="k" d="M30 19h13v20H30Z"/><path class="c" d="M36.500 22l4 7-4 7-4-7Z"/>',
  help: '<path d="M15 16c0-7 4-11 10-11s11 4 11 10c0 8-9 8-9 16h-6c0-11 8-11 8-16 0-3-2-4-4-4-3 0-4 2-4 5ZM21 35h6v7h-6Z"/>',
  settings: '<path d="M4 10h22v5H4ZM38 10h6v5h-6ZM4 22h6v5H4ZM22 22h22v5H22ZM4 34h18v5H4ZM34 34h10v5H34Z"/><path d="M28 6h7v13h-7ZM12 18h7v13h-7ZM24 30h7v13h-7Z"/>',
  sound: '<path d="M3 17h9L24 6v36L12 31H3Z"/><path d="M30 15l3-3c7 7 7 17 0 24l-3-3c5-5 5-13 0-18ZM37 8l3-3c11 11 11 27 0 38l-3-3c9-9 9-23 0-32Z"/>',
  mute: '<path d="M3 17h9L24 6v36L12 31H3Z"/><path d="M29 17l3-3 6 6 6-6 3 3-6 7 6 7-3 3-6-6-6 6-3-3 6-7Z"/>',
  close: '<path d="M8 12l4-4 12 12L36 8l4 4-12 12 12 12-4 4-12-12-12 12-4-4 12-12Z"/>',
  check: '<path d="M5 25l6-6 9 9L38 8l6 6-24 28Z"/>',
  plus: '<path d="M20 6h8v14h14v8H28v14h-8V28H6v-8h14Z"/>', minus: '<path d="M6 20h36v8H6Z"/>',
  search: '<path d="M20 4c9 0 16 7 16 16 0 3-1 6-2 8l11 11-5 5-11-11c-3 2-6 2-9 2C11 34 4 28 4 20S11 4 20 4Z"/><circle class="k" cx="20" cy="20" r="10"/>',
  skip: '<path d="M6 7l16 17L6 41ZM22 7l16 17-16 17ZM38 7h5v34h-5Z"/>', replay: '<path d="M24 5c11 0 19 8 19 19s-8 19-19 19c-9 0-16-6-18-14l6-1c2 5 6 9 12 9 7 0 13-6 13-13s-6-13-13-13c-4 0-7 1-9 4l6 5H4V5l6 6c3-4 8-6 14-6Z"/>',
  copy: '<path d="M4 4h26v6H10v24H4Z"/><path d="M16 14h28v30H16Z"/><path class="k" d="M22 21h16v3H22ZM22 28h16v3H22ZM22 35h10v3H22Z"/>',
  scroll: '<path d="M8 3h30c5 0 7 3 7 7v4H34v26c0 4-3 6-6 6H7c-4 0-6-3-6-7v-3h11V9c0-3-1-5-4-6Z"/><path class="k" d="M17 13h12v3H17ZM17 20h12v3H17ZM17 27h8v3h-8Z"/>',
  hammer: '<path d="M8 6h22l8 7-3 8H8l-5-7ZM18 21h8v26h-8Z"/><path class="c" d="M10 11h15v4H10Z"/>',
  lock: '<path d="M13 21v-7c0-7 4-12 11-12s11 5 11 12v7h5v24H8V21ZM19 21h10v-7c0-4-2-6-5-6s-5 2-5 6Z"/>',
  pin: '<path d="M17 2h22v5l-4 3 1 11 7 7v4H29l-2 14h-2l-2-14H9v-4l8-7 1-11-4-3Z"/>',
  dodge: '<path d="M27 3l18 21-18 21v-9l10-12L27 12ZM9 10l12 14L9 38v-8l5-6-5-6Z"/>',
  life: '<path d="M24 45L5 26C0 19 4 7 14 7c5 0 8 3 10 6 2-3 5-6 10-6 10 0 14 12 9 19Z"/>',
  infusion: '<path d="M24 1l9 17 14 6-14 6-9 17-9-17-14-6 14-6Z"/><path class="c" d="M24 13l5 8 8 3-8 3-5 8-5-8-8-3 8-3Z"/>',
  lmb: '<path d="M24 2c9 0 15 6 15 15v14c0 9-6 15-15 15S9 40 9 31V17C9 8 15 2 24 2Z"/><path class="k" d="M24 5.500c7 0 11.500 5 11.500 11.500v14c0 7-4.500 11.500-11.500 11.500S12.500 38 12.500 31V22H25V5.500Z"/>',
  rmb: '<path d="M24 2c9 0 15 6 15 15v14c0 9-6 15-15 15S9 40 9 31V17C9 8 15 2 24 2Z"/><path class="k" d="M24 5.500C17 5.500 12.500 10.500 12.500 17v14c0 7 4.500 11.500 11.500 11.500S35.500 38 35.500 31V22H23V5.500Z"/>',
  flame: flame(24, 46, 34, 44) + flame(24.500, 46, 16, 23, 'c'),
};
const ALIAS: [RegExp, string][] = [
  [/arsonist/, 'skeletal_arsonist'], [/hound/, 'infernal_hound'], [/magus|k.?tash/, 'demon_magus'], [/demon_?form/, 'demon_form'], [/solerai/, 'spirits_of_solerai'], [/raging|spirits?$/, 'raging_spirits'],
  [/frost.?mage|cryomancer/, 'frost_mage'], [/frost|ice|cold|freez/, 'frost'], [/comet|meteor/, 'comet'], [/storm|rain/, 'firestorm'], [/wall/, 'flame_wall'], [/bomb|detonate|explo/, 'living_bomb'],
  [/fireball|firebolt/, 'fireball'], [/incinerate|flameblast|breath/, 'incinerate'], [/orb|solar|sun/, 'solar_orb'], [/flammab|weakness|curse|mark|despair|enfeeble/, 'curse'], [/skelet|zombie|spectre|minion/, 'skeleton'], [/offering|command|convocation/, 'command'],
];
const SLOTS: [RegExp, string][] = [[/staff|stave/, 'staff'], [/wand/, 'wand'], [/sceptre/, 'sceptre'], [/focus|foci/, 'focus'], [/shield/, 'shield'], [/off.?hand/, 'focus'], [/weapon|main.?hand/, 'staff'], [/helm|head/, 'helmet'], [/body|chest|armou?r/, 'body'],
  [/glove/, 'gloves'], [/boot/, 'boots'], [/belt/, 'belt'], [/amulet|neck/, 'amulet'], [/ring/, 'ring'], [/charm/, 'charm'], [/jewel/, 'jewel'], [/flask/, 'flask']];

export type IconName = string;
export const icon = (name: IconName, extra = ''): SVGSVGElement => svg(A[name] ?? A.spell!, '0 0 48 48', `ic ${extra}`);
export function skillIcon(s: Skill, extra = ''): SVGSVGElement {
  const id = (s.asset || s.id).toLowerCase();
  const key = A[s.id] ? s.id : A[id] ? id : ALIAS.find(([r]) => r.test(s.id) || r.test(s.name.toLowerCase()))?.[1] ?? s.kind;
  return icon(A[key] ? key : 'spell', `h-${s.heat} ${extra}`);
}
export const slotIcon = (id: string, extra = ''): SVGSVGElement => icon(SLOTS.find(([r]) => r.test(id.toLowerCase()))?.[1] ?? 'jewel', extra);
export const iconNames = Object.keys(A);
