/** One animation loop for the whole interface. It stops completely when nobody needs a frame. */
type Tick = (dt: number, now: number) => void;
const subs = new Set<Tick>();
let raf = 0, last = 0, held = false;
function step(now: number): void {
  raf = 0;
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  for (const f of [...subs]) f(dt, now / 1000);
  wake();
}
function wake(): void { if (!raf && subs.size && !held) raf = requestAnimationFrame(step); }
export const ticker = {
  add(f: Tick): void { if (!subs.size) last = performance.now(); subs.add(f); wake(); },
  remove(f: Tick): void { subs.delete(f); },
  has: (f: Tick): boolean => subs.has(f),
  /** The player is in the game: hold the last frame. */
  hold(on: boolean): void { held = on; if (on && raf) { cancelAnimationFrame(raf); raf = 0; } else if (!on) { last = performance.now(); wake(); } },
};
