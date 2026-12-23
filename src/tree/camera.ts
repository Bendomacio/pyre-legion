/** 2D camera: smooth wheel zoom about the cursor, pinch, inertial drag, and van Wijk flights between views. */
export interface View { x: number; y: number; k: number; }   // centre in tree units, CSS px per unit
export class Camera {
  x = 0; y = 0; k = 0.05; w = 1; h = 1; min = 0.02; max = 2.6; bound = 13500;
  private vx = 0; private vy = 0; private goalK = 0; private ax = 0; private ay = 0;
  private fly: { a: View; b: View; t: number; dur: number; S: number; r0: number; u0: number; u1: number } | null = null;
  get moving(): boolean { return !!this.fly || !!this.goalK || Math.abs(this.vx) + Math.abs(this.vy) > 4; }
  toWorld(px: number, py: number): [number, number] { return [(px - this.w / 2) / this.k + this.x, (py - this.h / 2) / this.k + this.y]; }
  toScreen(x: number, y: number): [number, number] { return [(x - this.x) * this.k + this.w / 2, (y - this.y) * this.k + this.h / 2]; }
  private keep(): void { const m = this.bound; this.x = Math.max(-m, Math.min(m, this.x)); this.y = Math.max(-m, Math.min(m, this.y)); }
  stop(): void { this.fly = null; this.goalK = 0; this.vx = this.vy = 0; }
  drag(dx: number, dy: number): void { this.stop(); this.x -= dx / this.k; this.y -= dy / this.k; this.keep(); }
  fling(vx: number, vy: number): void { this.vx = vx; this.vy = vy; }
  zoomBy(f: number, px: number, py: number, instant = false): void {
    const base = this.goalK || this.k; this.fly = null; this.vx = this.vy = 0;
    this.goalK = Math.max(this.min, Math.min(this.max, base * f)); this.ax = px; this.ay = py;
    if (instant) { this.setK(this.goalK); this.goalK = 0; }
  }
  private setK(k: number): void { const [wx, wy] = this.toWorld(this.ax, this.ay); this.k = k; this.x = wx - (this.ax - this.w / 2) / k; this.y = wy - (this.ay - this.h / 2) / k; this.keep(); }
  goto(v: View, instant: boolean): void {
    this.stop(); v.k = Math.max(this.min, Math.min(this.max, v.k));
    if (instant) { Object.assign(this, v); return; }
    // van Wijk & Nuij: the path that feels like constant speed when panning and zooming together
    const a = { x: this.x, y: this.y, k: this.k }, w0 = this.w / a.k, w1 = this.w / v.k, u1 = Math.hypot(v.x - a.x, v.y - a.y), rho = 1.3, r2 = rho * rho;
    let S: number, r0 = 0;
    if (u1 < 1) S = Math.abs(Math.log(w1 / w0)) / rho;
    else { const b = (i: number): number => { const w = i ? w1 : w0; return (w1 * w1 - w0 * w0 + (i ? -1 : 1) * r2 * r2 * u1 * u1) / (2 * w * r2 * u1); }, r = (i: number): number => Math.log(-b(i) + Math.sqrt(b(i) * b(i) + 1)); r0 = r(0); S = (r(1) - r0) / rho; }
    if (S < 1e-3) { Object.assign(this, v); return; }
    this.fly = { a, b: v, t: 0, dur: Math.max(0.45, Math.min(1.9, S * 0.62)), S, r0, u0: 0, u1 };
  }
  /** Where the camera is heading (for tests and follow logic). */
  get target(): View { return this.fly?.b ?? { x: this.x, y: this.y, k: this.goalK || this.k }; }
  step(dt: number): void {
    const f = this.fly;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.dur); const e = f.t * f.t * f.t * (f.t * (f.t * 6 - 15) + 10), s = e * f.S, rho = 1.3, w0 = this.w / f.a.k;
      if (f.t >= 1) { Object.assign(this, f.b); this.fly = null; return; }
      if (f.u1 < 1) { this.k = f.a.k * Math.exp(Math.log(f.b.k / f.a.k) * e); this.x = f.a.x + (f.b.x - f.a.x) * e; this.y = f.a.y + (f.b.y - f.a.y) * e; return; }
      const c0 = Math.cosh(f.r0), u = (w0 / (rho * rho)) * (c0 * Math.tanh(rho * s + f.r0) - Math.sinh(f.r0)), q = u / f.u1;
      this.x = f.a.x + (f.b.x - f.a.x) * q; this.y = f.a.y + (f.b.y - f.a.y) * q; this.k = (f.a.k * Math.cosh(rho * s + f.r0)) / c0; return;
    }
    if (this.goalK) { const r = Math.log(this.goalK / this.k); if (Math.abs(r) < 5e-4) { this.setK(this.goalK); this.goalK = 0; } else this.setK(this.k * Math.exp(r * (1 - Math.exp(-dt * 13)))); }
    if (Math.abs(this.vx) + Math.abs(this.vy) > 4) { this.x -= (this.vx * dt) / this.k; this.y -= (this.vy * dt) / this.k; const d = Math.exp(-dt * 5.5); this.vx *= d; this.vy *= d; this.keep(); } else this.vx = this.vy = 0;
  }
}
