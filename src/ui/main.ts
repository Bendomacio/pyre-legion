/** Wires the modules together: one level, one station, one place that decides what is awake. */
import type { Quality, World } from '../contracts/app';
import type { Skill } from '../contracts/schema';
import { data as base } from '../data';
import type { App, Screen } from './app';
import { ArenaHudView } from './arenaHud';
import { Armoury } from './armoury';
import { Ascent, Moment } from './ascent';
import { ActionBar, SkillCard } from './bar';
import { Companion } from './companion';
import { Dialogs } from './dialogs';
import { cls, fill, h, isTyping } from './dom';
import { createFlat } from './flat';
import { Fuse } from './fuse';
import { icon } from './icons';
import { setLiveKeys, setSkillKeys } from './keys';
import { liveCopy, patchSims } from './swaps';
import { looksLikeItem } from './loot';
import { loadArena, loadWorld, webgl } from './modules';
import { Opening } from './opening';
import { Plan } from './plan';
import { sound } from './sound';
import { lessMotion, onMotion, store } from './store';
import { ticker } from './ticker';
import { TreeScreen } from './treeScreen';

const NAV: [Screen, string, string][] = [['ascent', 'Ascent', 'H'], ['arena', 'Arena', 'G'], ['tree', 'Tree', 'P'], ['armoury', 'Armoury', 'I']];
const root = document.documentElement, $ = <T extends Element>(q: string) => document.querySelector(q) as T;

export async function start(): Promise<void> {
  const data = liveCopy(base), plan = new Plan(data), host = $<HTMLElement>('#app'), canvas = $<HTMLCanvasElement>('#world'), stillCanvas = $<HTMLCanvasElement>('#still');
  let world: World = createFlat(), flat = true, entered = false, blurred = false;
  setSkillKeys(data.stages.flatMap(s => s.bar.map(b => b.key)));
  const quality = (): Quality => store.state.companion ? 'companion' : store.state.quality !== 'auto' ? store.state.quality : matchMedia('(hover: none), (max-width: 899px)').matches ? 'balanced' : 'showpiece';

  // ---- shared context
  const app: App = {
    data, plan, get world() { return world; }, sim: null, go, setLevel: l => fuse.go(l), companion, open: d => dialogs.open(d), notice,
    showSkill: id => { if (store.state.station === 'ascent' && !store.state.companion) world.showSkill(id); },
    judge(text) { if (store.state.companion) { if (text) comp.runJudge(text); else comp.showLoot(true); return; } go('armoury'); armoury.show('judge'); if (text) armoury.judge.run(text); else armoury.judge.box.focus({ preventScroll: true }); },
    async replayFilm() { companion(false); go('ascent'); await want3d(); entered = false; cls(root, 'opening-on', true); mode(); insets(); await world.goto('altar', { instant: true }); await opening.replay(world); enter(true); },
  };
  const card = new SkillCard(app), bar = new ActionBar(app, card), moment = new Moment(plan), ascent = new Ascent(app, bar), arena = new ArenaHudView(app, bar), tree = new TreeScreen(app), armoury = new Armoury(app), dialogs = new Dialogs(app);
  const fuse = new Fuse(plan, { change: levelChanged, sound: k => sound.sfx(`fuse-${k}`) }), comp = new Companion(app, keys, paste);
  /** The five loudest skills, so a stranger sees the build before reading anything. */
  const loud = ['flame_wall', 'firestorm', 'comet', 'infernal_hound', 'raging_spirits'].map(id => plan.skill.get(id)).filter((s): s is Skill => !!s);
  const flipMute = () => store.set({ muted: !store.state.muted }), openMute = h('button', { class: 'icon-btn', type: 'button', on: { click: flipMute } });
  const opening = new Opening({ name: data.meta.name, tagline: data.meta.tagline, what: `Path of Exile 2 ${data.meta.klass} build: firestorms and burning minions`, mute: openMute, skills: loud.length >= 4 ? loud : data.skills.slice(0, 5), guide: () => opening.close(), companion: () => { companion(true); opening.close(); } });

  // ---- frame around the screens
  const muteBtn = h('button', { class: 'icon-btn', type: 'button', on: { click: flipMute } });
  const nav = h('nav', { class: 'stations', 'aria-label': 'Stations' }, NAV.map(([id, name, key]) => h('button', { type: 'button', 'data-s': id, 'aria-label': name, 'aria-keyshortcuts': key, on: { click: () => go(id) } }, icon(id), h('span', null, name))));
  const tool = (ic: string, name: string, fn: () => void) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': name, title: name, on: { click: fn } }, icon(ic));
  const top = h('header', { class: 'top' }, h('button', { class: 'brand', type: 'button', 'aria-label': `${data.meta.name}. Replay the film`, title: 'Replay film', on: { click: () => app.replayFilm() } }, data.meta.name), nav,
    h('div', { class: 'tools' }, h('button', { class: 'btn quiet to-comp', type: 'button', 'aria-label': 'Companion mode', 'aria-keyshortcuts': 'C', on: { click: () => companion(true) } }, icon('companion'), h('span', null, 'Companion')), tool('scroll', 'Take it with you', () => dialogs.open('take')), muteBtn, tool('settings', 'Settings', () => dialogs.open('settings')), tool('help', 'Keys and help', () => dialogs.open('help'))));
  const toast = h('div', { class: 'toast plate', role: 'status', 'aria-live': 'polite' }), screens: Record<Screen, { el: HTMLElement }> = { ascent, arena, tree, armoury };
  const hearth = h('div', { class: 'hearth' }, h('div', { class: 'bench' }, arena.life.el, h('div', { class: 'anvil' }, arena.emberRow, bar.el), arena.mana.el), h('div', { class: 'fuse-wrap' }, fuse.readout, fuse.el));
  host.append(top, ...Object.values(screens).map(s => s.el), moment.el, hearth, card.el, comp.el, toast, opening.el);
  arena.bindCanvas(canvas); arena.bindCanvas(stillCanvas);

  // ---- level
  let liveKeys = '', from = store.state.level, showT = 0, stageT = 0;
  function levelChanged(level: number, settled: boolean): void {
    if (level !== store.state.level) { store.own = null; store.set({ level }); }
    if (level < from) from = level;
    clearTimeout(showT);
    showT = window.setTimeout(() => {
      const c = plan.change(from, level); from = level; if (!c || !entered || store.state.companion || store.state.station === 'arena') return;
      bar.redraw(); bar.update(level, new Set(c.skills.map(s => s.id))); moment.show(c);
    }, settled ? 60 : 220);
  }
  const push = (): void => { stageT = 0; const l = store.state.level; tune(l); world.setStage(plan.stage(l), l); };
  /** Which keys are in use, and what the chosen swaps change, both depend on the level. */
  function tune(l: number): void { const keys = plan.stage(l).bar.map(b => b.key).join(); if (keys !== liveKeys) { liveKeys = keys; setLiveKeys(keys.split(',')); arena.redraw(); } if (patchSims(base, data, store.state.swap, l) && cur === 'arena' && entered && !store.state.companion) arena.enter(); }
  function paint(all = false): void {
    const s = store.state; if (s.companion) { comp.update(); return; }
    if (s.station === 'ascent' || all) ascent.update(); if (s.station === 'armoury' || all) armoury.update(); if (s.station === 'tree') tree.update();
    bar.update(s.level); fuse.setBonuses(s.bonus);
  }
  store.on((s, c) => {
    if (c.has('level') && !stageT) stageT = window.setTimeout(push, 70);
    if (['level', 'done', 'bonus', 'gear', 'station', 'companion'].some(k => c.has(k as keyof typeof s))) paint();
    if (c.has('keys') || c.has('move')) { bar.redraw(); arena.redraw(); paint(); }
    if (c.has('volume') || c.has('muted')) { sound.volume(); mutePaint(); }
    if (c.has('quality') || c.has('companion')) world.setQuality(quality());
    if (c.has('bonus')) dialogs.refresh(); if (c.has('swap')) push();
  });
  function mutePaint(): void { const m = store.state.muted; for (const b of [muteBtn, openMute]) { fill(b, icon(m ? 'mute' : 'sound')); b.setAttribute('aria-label', m ? 'Sound on' : 'Mute'); b.title = m ? 'Sound on' : 'Mute'; } }

  // ---- stations
  let cur: Screen | null = null;
  function go(s: Screen): void {
    if (store.state.companion) companion(false);
    if (cur === s) return; leave(); cur = s; store.set({ station: s }); address(); if (entered) { sound.sfx('station'); arrive(false); }
  }
  function leave(): void { card.close(true); moment.clear(); if (cur === 'arena') arena.leave(); if (cur === 'tree') { screens.tree.el.hidden = true; tree.leave(); } }
  function arrive(instant: boolean): void {
    const s = cur ?? store.state.station; cur = s; document.body.dataset.screen = s;
    for (const k of Object.keys(screens) as Screen[]) screens[k].el.hidden = k !== s;
    for (const b of nav.children) { if ((b as HTMLElement).dataset.s === s) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    insets(); void world.goto(s, { instant }); sound.ambience(s); if (s === 'arena') arena.enter(); if (s === 'tree') void tree.enter(); paint(); awake();
  }
  function insets(): void {
    const rem = parseFloat(getComputedStyle(root).fontSize), wide = innerWidth >= 900, side = wide ? 21 * rem : 0, s = store.state.station, foot = hearth.offsetHeight;
    // First screen: she stands on the left and the title has the right. On a phone she stands between title and seal.
    if (!entered) { world.setInsets(innerWidth >= 900 && innerWidth > innerHeight * 1.2 ? { left: 0, right: innerWidth * 0.44, top: 0, bottom: 0 } : { left: 0, right: 0, top: innerHeight * 0.3, bottom: innerHeight * 0.3 }); return; }
    world.setInsets(s === 'armoury' && wide ? { left: innerWidth * 0.3, right: innerWidth * 0.3, top: 4 * rem, bottom: 0 } : s === 'arena' ? { left: 0, right: 0, top: 6 * rem, bottom: foot } : { left: wide ? side * 1.25 : innerWidth * 0.4, right: side * 0.75, top: wide ? 4 * rem : 11 * rem, bottom: wide ? foot : foot + 12 * rem });
    tree.setInsets({ left: rem, right: rem, top: (wide ? 8 : 14) * rem, bottom: 10 * rem });
  }
  let sizeT = 0; addEventListener('resize', () => { card.close(true); clearTimeout(sizeT); sizeT = window.setTimeout(insets, 160); });

  // ---- companion
  function companion(on: boolean): void {
    if (store.state.companion === on) return; if (on) leave(); else comp.close();
    store.set({ companion: on }); address(); mode(); if (!on && entered) { cur = store.state.station; arrive(true); fuse.setLevel(store.state.level, true); }
  }
  function mode(): void {
    const on = store.state.companion; cls(root, 'companion', on); comp.el.hidden = !on; for (const e of [top, hearth, ...Object.values(screens).map(s => s.el)]) e.inert = on || !entered; comp.el.inert = !entered;
    if (on) { comp.update(); sound.ambience('companion'); } awake();
  }

  // ---- what is awake: nothing moves while the player is in the game
  function awake(): void { const still = entered && (store.state.companion || blurred); ticker.hold(still); world.setPaused(still); fuse.setLive(!still && entered && store.state.station !== 'arena'); tree.pause(still); cls(root, 'still', still); }
  addEventListener('blur', () => { if (opening.filming || document.activeElement?.tagName === 'IFRAME') return; blurred = true; awake(); }); addEventListener('focus', () => { blurred = false; awake(); });
  document.addEventListener('visibilitychange', () => { blurred = document.hidden && !opening.filming; awake(); });
  /** The 3D world reads this too: with less motion its film becomes held pictures. */
  const calmWorld = (w: World): void => { (w as World & { motion?: 'auto' | 'less' | 'full' }).motion = store.state.motion; };
  const calm = (): void => { cls(root, 'less', lessMotion()); calmWorld(world); }; onMotion(calm); calm();

  // ---- keys and paste, everywhere
  function keys(e: KeyboardEvent): void {
    if (e.key === 'Escape' && isTyping(e.target)) (e.target as HTMLElement).blur(); else if (isTyping(e.target)) return;
    if (e.key === 'Escape' && opening.filming) { e.preventDefault(); opening.finish(); return; }   // leaves the film, like Skip
    if (e.ctrlKey || e.metaKey || e.altKey || dialogs.isOpen || !entered) return;
    const k = e.key.toLowerCase(), inComp = store.state.companion, act: Record<string, () => void> = { c: () => companion(!inComp), h: () => go('ascent'), g: () => go('arena'), p: () => go('tree'), i: () => go('armoury'), l: () => app.judge(), b: () => dialogs.open('bonuses'), m: () => store.set({ muted: !store.state.muted }), o: () => dialogs.open('settings'), '?': () => dialogs.open('help') };
    if (k === 'escape') { if (!comp.back()) { card.close(true); moment.clear(); } return; }
    if (act[k]) { if (!e.repeat) { e.preventDefault(); act[k]!(); } return; }
    const at = e.target as Element;
    if (!at.closest?.('.tree-host,.seg') && (store.state.station !== 'arena' || inComp)) fuse.key(e);
  }
  function paste(e: ClipboardEvent): void { const t = e.clipboardData?.getData('text/plain') ?? ''; if (!entered || !looksLikeItem(t)) return; e.preventDefault(); app.judge(t); }
  addEventListener('keydown', keys); addEventListener('paste', paste);
  // Arrow keys move inside every tab strip.
  document.addEventListener('keydown', e => { const s = (e.target as Element).closest?.('.seg'); if (!s || !/^Arrow(Left|Right)$/.test(e.key)) return; const b = [...s.querySelectorAll('button')], n = b[(b.indexOf(e.target as HTMLButtonElement) + (e.key === 'ArrowRight' ? 1 : -1) + b.length) % b.length]; n?.focus(); n?.click(); e.preventDefault(); });
  let noteT = 0; function notice(msg: string): void { toast.textContent = msg; cls(toast, 'on', true); clearTimeout(noteT); noteT = window.setTimeout(() => cls(toast, 'on', false), 3200); }

  // ---- simple links: #tree, #companion, #level-41. Nothing about the player goes in them.
  function address(): void { if (!entered) return; const want = `#${store.state.companion ? 'companion' : store.state.station}`; if (location.hash !== want) try { history.pushState(null, '', want); } catch { /* sandboxed frame */ } }
  function follow(): boolean {
    const m = /^#(?:(ascent|arena|tree|armoury|companion)|level-(\d{1,3}))$/.exec(location.hash); if (!m) return false;
    if (m[1] === 'companion') { companion(true); return true; }
    companion(false); if (m[1]) { go(m[1] as Screen); return true; }
    const l = Math.min(100, Math.max(1, Number(m[2]))), mine = store.own ?? store.state.level, seen = store.state.seen; go('ascent');
    if (l !== store.state.level) { if (entered) fuse.go(l); store.own = seen ? mine : null; store.set({ level: l }); if (seen) notice(`Showing level ${l}. Yours is still ${mine}.`); }
    return true;
  }
  addEventListener('popstate', () => { if (entered) follow(); });

  // ---- hand-over
  function enter(lit: boolean): void {
    entered = true; blurred = document.hidden; store.set({ seen: true }); cls(root, 'opening-on', false); from = store.state.level; mode();
    if (!store.state.companion) { push(); arrive(!lit); } fuse.setLevel(store.state.level, true); if (lit && !lessMotion()) fuse.intro();
  }
  ticker.add(dt => { if (entered && cur === 'arena' && !store.state.companion) arena.frame(dt); });

  // ---- load: the interface and a painted still are up at once, the 3D world joins when it is ready
  let coming: Promise<void> | null = null;
  const want3d = (): Promise<void> => coming ??= bring3d();
  async function bring3d(): Promise<void> {
    if (/[?&]flat\b/.test(location.search) || !webgl()) return;
    const w = await loadWorld(); if (!w) return;
    calmWorld(w); try { await w.init(canvas, data, p => opening.progress(p)); } catch (e) { console.warn('3D world failed, staying with stills', e); try { w.dispose(); } catch { /* already gone */ } return; }
    const old = world, l = store.state.level; old.arena.unbind(); world = w; flat = false; w.setQuality(quality()); w.setStage(plan.stage(l), l); insets();
    canvas.addEventListener('world:lost', () => void fallBack(), { once: true });
    await w.goto(entered ? store.state.station : 'altar', { instant: true }); if (entered && cur === 'arena' && app.sim) w.arena.bind(app.sim);
    // The driver can take the context away at any moment: from here on, only the world still in charge may hide the painted one.
    if (world !== w) { old.dispose(); return; }
    cls(canvas, 'up', true); setTimeout(() => { old.dispose(); if (world === w) stillCanvas.hidden = true; }, 700); awake();
  }
  /** The graphics driver took the 3D view away: carry on with the painted one. */
  async function fallBack(): Promise<void> {
    if (flat) return; const old = world; flat = true; old.arena.unbind(); stillCanvas.hidden = false; cls(canvas, 'up', false); world = createFlat(); await world.init(stillCanvas, data, () => undefined); insets(); push();
    await world.goto(entered ? store.state.station : 'altar', { instant: true }); if (cur === 'arena' && entered && app.sim) world.arena.bind(app.sim); awake(); try { old.dispose(); } catch { /* context is gone */ }
  }
  mutePaint(); mode(); cls(root, 'opening-on', true); document.body.dataset.screen = store.state.station; for (const s of Object.values(screens)) s.el.hidden = s.el.id !== store.state.station; paint(true);
  await world.init(stillCanvas, data, () => undefined); insets(); push();
  store.on((_, c) => { if (c.has('companion') && !store.state.companion) void want3d(); });
  void loadArena(data).then(s => { app.sim = s; if (cur === 'arena' && entered && !store.state.companion) arena.enter(); });
  const straight = follow() || store.state.seen;
  if (straight) { cur = null; enter(false); opening.close(); }
  // Companion never downloads the 3D world until somebody leaves it.
  if (store.state.companion) void sound.load();
  else void want3d().then(() => { if (!entered) opening.arm(world); return sound.load(); });
  if (!straight) { await opening.wait(); enter(!store.state.companion); address(); }
}
