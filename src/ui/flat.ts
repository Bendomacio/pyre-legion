/** Painted stand-in for the 3D world: used without WebGL 2, or if the world fails. Draws only when something changes. */
import type { ArenaEvent, ArenaSim, StationId, Vec2, World } from '../contracts/app';
import type { Skill, Stage } from '../contracts/schema';

export function createFlat(): World {
  let dogs: Skill | undefined;
  let cv: HTMLCanvasElement, g: CanvasRenderingContext2D, station: StationId = 'altar', level = 1, ember = 0, sim: ArenaSim | null = null, raf = 0, paused = false, filmT = 0, filming = false;
  const seedRnd = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const glow = (x: number, y: number, r: number, c: string, a: number) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  /** One lick of fire: hot at the root, gone at the tip. */
  const lick = (x: number, y: number, w: number, ht: number, lean: number, cols: [string, string, string], a: number): void => {
    const q = g.createLinearGradient(0, y, 0, y - ht); q.addColorStop(0, cols[0]); q.addColorStop(0.35, cols[1]); q.addColorStop(0.8, cols[2]); q.addColorStop(1, 'transparent');
    g.globalAlpha = a; g.fillStyle = q; g.beginPath(); g.moveTo(x - w / 2, y); g.bezierCurveTo(x - w * 0.7, y - ht * 0.42, x - w * 0.05 + lean * 0.4, y - ht * 0.5, x + lean, y - ht); g.bezierCurveTo(x + w * 0.2 + lean * 0.6, y - ht * 0.6, x + w * 0.75, y - ht * 0.36, x + w / 2, y); g.bezierCurveTo(x + w * 0.4, y + w * 0.55, x - w * 0.4, y + w * 0.55, x - w / 2, y); g.fill(); g.globalAlpha = 1;
  };
  const FIRE: [string, string, string] = ['#ffdf9a', '#ff7a1f', '#8a1c08'], ROSE: [string, string, string] = ['#ffd9dc', '#e5173f', '#4d0716'];
  let room = { left: 0, right: 0, top: 0, bottom: 0 };
  const narrow = () => innerWidth < 900 && innerHeight > innerWidth;
  const draw = (): void => {
    if (!g) return;
    const d = Math.min(1.5, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    const lit = station !== 'altar', heat = lit ? 0.3 + level / 140 : ember * 0.6, U = Math.min(H, W * 1.5) * (narrow() ? 0.8 : 1), hz = narrow() && station !== 'altar' ? H * 0.4 : H * 0.55, cx = station === 'altar' ? (room.left + W - room.right) / 2 : W / 2, rnd = seedRnd(11), foot = hz + U * 0.14;
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0b0c11'); sky.addColorStop(0.5, '#1d171a'); sky.addColorStop(1, '#0c0807'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // Cold moon, and cloud banks that only its light and the fire can show.
    const mx = W * 0.72, my = H * 0.17; glow(mx, my, U * 0.62, '#5f7f9c', 0.34); glow(mx, my, U * 0.09, '#a9bfd0', 0.4);
    for (let i = 0; i < 26; i++) { const x = rnd() * W, y = hz * (0.12 + rnd() * 0.75), r = U * (0.1 + rnd() * 0.2); g.save(); g.translate(x, y); g.scale(2.8, 0.42); glow(0, 0, r, rnd() < 0.5 ? '#090a0d' : heat > 0.2 && y > hz * 0.5 ? '#3a1610' : '#262c35', 0.5); g.restore(); }
    g.globalCompositeOperation = 'lighter'; glow(cx, hz, U * 0.95, '#7a1c08', heat * 0.85); glow(cx, hz + U * 0.04, U * 0.42, '#ff5a14', heat * 0.5);
    if (lit && level >= 41 && station !== 'arena') { // the comet you will soon be dropping
      const tx = cx - U * (narrow() ? 0.32 : 0.4), ty = narrow() ? H * 0.33 : H * 0.36; g.save(); g.translate(tx, ty); g.rotate(-0.72); for (let i = 0; i < 9; i++) { g.save(); g.rotate(Math.PI / 2); lick((rnd() - 0.5) * U * 0.03, 0, U * (0.035 + rnd() * 0.02), U * (0.13 + rnd() * (narrow() ? 0.05 : 0.17)), (rnd() - 0.5) * U * 0.02, FIRE, 0.3); g.restore(); } g.restore(); glow(tx, ty, U * 0.11, '#ff5a14', 0.7); glow(tx, ty, U * 0.035, '#fff1cf', 1);
    }
    g.globalCompositeOperation = 'source-over';
    for (let l = 0; l < 3; l++) {
      const pts: [number, number][] = []; for (let i = 0; i <= 90; i++) { const u = i / 90, e = Math.abs(u * 2 - 1); pts.push([u * W, hz + l * U * 0.045 - e ** 1.3 * U * (0.24 - l * 0.06) * (0.55 + rnd() * 0.18 + 0.25 * Math.sin(u * 17 + l * 2.3) + 0.12 * Math.sin(u * 41 + l))]); }
      g.fillStyle = ['#17110f', '#100b0a', '#0a0706'][l]!; g.beginPath(); g.moveTo(0, H); for (const [x, y] of pts) g.lineTo(x, y); g.lineTo(W, H); g.fill();
      g.strokeStyle = l === 2 ? '#a5451a' : '#46525d'; g.globalAlpha = l === 2 ? heat * 0.55 : 0.28; g.lineWidth = 1; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.globalAlpha = 1;
    }
    if (sim && station === 'arena') { arena(W, H); return; }
    g.globalCompositeOperation = 'lighter';
    if (lit) { // the wall of fire, wider and taller as you level
      const span = U * (0.4 + level / 170), n = Math.round(80 + level * 1.6), tall = U * (0.12 + level / 600); g.save(); g.translate(cx, foot); g.scale(2.6, 0.6); glow(0, 0, span * 0.5, '#ff5a14', 0.5); g.restore();
      for (let i = 0; i < n; i++) { const u = (rnd() + rnd() * 0.6 - 0.8) * 1.25, k = Math.max(0, 1 - Math.abs(u) ** 1.5); lick(cx + u * span, foot + U * 0.006, U * (0.01 + rnd() * 0.022) * (0.4 + k * 0.8), tall * (0.06 + k * (0.45 + rnd() * 0.8)), (rnd() - 0.4) * U * 0.05 * k, FIRE, 0.16 + rnd() * 0.2); }
    }
    g.globalCompositeOperation = 'source-over'; // altar steps
    for (const [w, y, c] of [[0.31, 0.045, '#0d0908'], [0.25, 0.02, '#120c0a'], [0.19, -0.004, '#17100d']] as const) { g.fillStyle = c; g.beginPath(); g.moveTo(cx - U * w, foot + U * (y + 0.028)); g.lineTo(cx - U * (w - 0.014), foot + U * y); g.lineTo(cx + U * (w - 0.014), foot + U * y); g.lineTo(cx + U * w, foot + U * (y + 0.028)); g.fill(); g.strokeStyle = '#ff7a2a'; g.globalAlpha = heat * 0.5; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - U * (w - 0.014), foot + U * y); g.lineTo(cx + U * (w - 0.014), foot + U * y); g.stroke(); g.globalAlpha = 1; }
    witch(cx, foot, U * 0.0033, heat);
    if (lit && level >= 10) { const n = Math.min(9, 2 + Math.floor(level / 11)); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + 0.7, x = cx + Math.cos(a) * U * (0.27 + rnd() * 0.12), y = foot - U * (0.2 + rnd() * 0.12) + Math.sin(a) * U * 0.07; if (Math.abs(x - cx) > U * 0.11) skull(x, y, U * 0.00075); } }
    if (lit && level >= 24) for (const [x, f] of ([[-0.36, 1], [0.37, -1], [-0.5, 1]] as const).slice(0, dogs?.sim.limit ?? 1)) hound(cx + x * U, foot + U * 0.062, U * 0.0021, f);
    g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 90; i++) { const y = rnd(), s = 0.6 + rnd() * 1.8; glow(cx + (rnd() - 0.5) * W * (0.4 + y * 0.6), H * y, s * 3, '#ff8a2b', rnd() * heat * 1.2); }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  };
  const witch = (x0: number, y0: number, s: number, heat: number): void => {
    const X = (v: number) => x0 + v * s, Y = (v: number) => y0 + v * s, body = new Path2D(), M = (x: number, y: number) => body.moveTo(X(x), Y(y)), C = (...p: [number, number, number, number, number, number]) => body.bezierCurveTo(X(p[0]), Y(p[1]), X(p[2]), Y(p[3]), X(p[4]), Y(p[5]));
    M(-30, 2); C(-24, -12, -19, -30, -13, -44); C(-11, -50, -12, -56, -9, -61); C(-13, -63, -15, -66, -14, -69); C(-10, -73, -7, -72, -5.500, -74); C(-7.500, -80, -6, -88, 1, -95); C(3, -91, 8, -86, 6.500, -76); C(8, -73, 12, -73, 14, -70); C(20, -74, 25, -80, 29, -87); C(31, -88.500, 33.500, -87, 32.500, -84.500); C(30, -76, 25, -65, 16, -58); C(12, -55, 11, -50, 13, -44); C(18, -28, 21, -12, 31, 2); C(18, 5, -16, 5, -30, 2); body.closePath();
    const q = g.createLinearGradient(X(-20), 0, X(28), 0); q.addColorStop(0, '#0c0a0c'); q.addColorStop(0.6, '#0a0605'); q.addColorStop(1, heat > 0.2 ? '#3a1509' : '#120b09'); g.fillStyle = q; g.fill(body);
    g.save(); g.clip(body); g.lineWidth = s * 2.2; g.strokeStyle = '#7f9db6'; g.globalAlpha = 0.5; g.save(); g.translate(s * 0.9, s * 0.4); g.stroke(body); g.restore(); g.strokeStyle = '#ff7a2a'; g.globalAlpha = 0.25 + heat * 0.7; g.save(); g.translate(-s * 1.4, 0); g.stroke(body); g.restore(); g.restore(); g.globalAlpha = 1;
    g.strokeStyle = '#000'; g.globalAlpha = 0.55; g.lineWidth = s; for (const [a, b] of [[-6, -15], [1, 2], [7, 17]] as const) { g.beginPath(); g.moveTo(X(a), Y(-50)); g.quadraticCurveTo(X(a * 1.2), Y(-24), X(b), Y(2)); g.stroke(); } g.globalAlpha = 1;
    g.globalCompositeOperation = 'lighter'; if (heat > 0.05) { glow(X(-0.6), Y(-81), s * 2.4, '#ffa63d', 0.9); glow(X(3.4), Y(-81), s * 2.4, '#ffa63d', 0.9); }
    const hx = X(31.500), hy = Y(-88), f = 0.35 + heat; for (let i = 0; i < 7; i++) lick(hx + (i - 3) * s * 1.5, hy + s * 2, s * 6, s * (12 + (i * 7 % 5) * 4) * f, (i - 3) * s * 1.2, FIRE, 0.45); glow(hx, hy, s * 34 * f, '#ff5a14', 0.6); glow(hx, hy, s * 6, '#fff1cf', 0.95); g.globalCompositeOperation = 'source-over';
  };
  const skull = (x: number, y: number, s: number): void => {
    g.globalCompositeOperation = 'lighter'; glow(x, y, s * 46, '#e5173f', 0.5); for (let i = 0; i < 5; i++) lick(x + (i - 2) * s * 5, y + s * 4, s * 13, s * (34 + (i * 3 % 4) * 9), (i - 2) * s * 3, ROSE, 0.4); g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#ffd9dc'; g.beginPath(); g.ellipse(x, y, s * 9, s * 9.500, 0, 0, 7); g.fill(); g.fillRect(x - s * 5, y + s * 6, s * 10, s * 7); g.fillStyle = '#4d0716'; g.beginPath(); g.ellipse(x - s * 3.600, y + s, s * 2.400, s * 2.900, 0.2, 0, 7); g.ellipse(x + s * 3.600, y + s, s * 2.400, s * 2.900, -0.2, 0, 7); g.fill();
  };
  /** Lean, horned, spined: drawn from our own hound model's side view. Faces right; the ground is y 0. */
  const HOUND = new Path2D('M28-40L37-37.500 48-33 47-31 36-31.500 32.500-29.500 44-25 42-23.500 30-25C26-22 24-17 20-13L18.500-10 17.500-2 22 0H12.500L14-3 13-10 8-14.500C2-15.500-5-19-10-21L-12-17-9.500-12.500-18-7.800-16.500-1.500-12 0H-20.500L-20.800-2-23.500-9-18.500-14C-23-18-25-22-23.500-26-31-24-38-24-45-30L-53-41-42.500-34.500C-36-28.500-30-31-22-32-10-34 0-32 8-36 14-40 20-40 28-40Z');
  const FAR = new Path2D('M12-20L24-9 24.500-2 29 0H20L20.500-3 17.500-8 6-16ZM-16-24L-13-13-24-8-24-1.500-20 0H-28L-28.500-8-23-14-24-24Z');
  const HORN = new Path2D('M30-39C24-45 15-46 7-55 11-44 17-39 26-37.500Z');
  const hound = (x: number, y: number, s: number, f: number): void => {
    g.globalCompositeOperation = 'lighter'; glow(x, y - s * 18, s * 54, '#e5173f', 0.4); for (let i = 0; i < 14; i++) lick(x + f * (i * 3.6 - 26) * s, y - s * (31 + i * 0.4), s * 5, s * (9 + (i * 5 % 7) * 2.4), -f * s * 9, ROSE, 0.34); g.globalCompositeOperation = 'source-over';
    g.save(); g.translate(x, y); g.scale(f * s, s); g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = '#070304'; g.fill(FAR); g.fillStyle = '#8b7568'; g.save(); g.translate(5, 0.6); g.globalAlpha = 0.55; g.fill(HORN); g.restore();
    g.fillStyle = '#c4ab98'; for (let i = 0; i < 12; i++) { const q = i / 11, bx = -21 + q * 40, by = -31.6 - Math.max(0, q - 0.45) * 11, t = 4 + Math.sin(q * 3.1) * 3; g.beginPath(); g.moveTo(bx - 1.1, by + 1.5); g.lineTo(bx - 3.6, by - t); g.lineTo(bx + 1.3, by + 1); g.fill(); }
    const hide = g.createLinearGradient(0, -40, 0, 0); hide.addColorStop(0, '#2a1518'); hide.addColorStop(0.5, '#0f0607'); hide.addColorStop(1, '#090405'); g.fillStyle = hide; g.fill(HOUND); g.strokeStyle = '#e5173f'; g.globalAlpha = 0.5; g.lineWidth = 0.5; g.stroke(HOUND); g.globalAlpha = 1;
    g.shadowColor = '#e5173f'; g.shadowBlur = 9 * s; g.strokeStyle = '#ff5a72'; g.lineWidth = 1.25; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(-4 + i * 2.900, -29.500 - i * 0.6); g.quadraticCurveTo(-1.500 + i * 2.900, -24, -5 + i * 2.900, -20 + i * 0.9); g.stroke(); }
    g.lineWidth = 0.7; for (const p of ['M17-26L20-21 17.500-18 20-14', 'M-18-26L-15-22-17.500-18-14-14.500', 'M15.500-9L17-5', 'M-21-8L-19-4', 'M-28-28.500L-36-27.500-42-31.500']) g.stroke(new Path2D(p));
    g.fillStyle = '#ff5a72'; g.fill(new Path2D('M34-30.800L45-30.600 41-27.200 34.500-29.300Z')); g.fillStyle = '#ffd9dc'; g.fill(new Path2D('M33.500-36.200L37.200-34.800 34.200-34.200Z')); g.shadowBlur = 0;
    g.fillStyle = '#d8c0ac'; g.fill(HORN); g.strokeStyle = '#5b463c'; g.lineWidth = 0.6; for (const [a, b, c2, d] of [[23, -42.500, 24.500, -38.500], [18.500, -45, 20.500, -40.500], [14.500, -47.500, 16, -43]] as const) { g.beginPath(); g.moveTo(a, b); g.lineTo(c2, d); g.stroke(); } g.restore();
  };
  const scale = () => Math.min(innerWidth, innerHeight * 1.5) / (sim!.size * 2.5), oy = () => innerHeight * 0.46;
  const arena = (W: number, H: number): void => {
    const k = scale(), now = performance.now() / 1000, at = (x: number, z: number): [number, number] => [W / 2 + x * k, oy() + z * k * 0.72], R = sim!.size * k;
    const disc = (x: number, y: number, r: number, c: string, a: number, line = 0): void => { g.globalAlpha = a; g.beginPath(); g.ellipse(x, y, r, r * 0.72, 0, 0, 7); if (line) { g.strokeStyle = c; g.lineWidth = line; g.stroke(); } else { g.fillStyle = c; g.fill(); } g.globalAlpha = 1; };
    const f = g.createRadialGradient(W / 2, oy(), 0, W / 2, oy(), R); f.addColorStop(0, '#3a1d12'); f.addColorStop(0.55, '#1d1210'); f.addColorStop(1, '#0d0908'); g.fillStyle = f; g.beginPath(); g.ellipse(W / 2, oy(), R, R * 0.72, 0, 0, 7); g.fill();
    disc(W / 2, oy(), R, '#8a4a28', 0.8, 2); disc(W / 2, oy(), R * 0.66, '#6b4028', 0.35, 1); disc(W / 2, oy(), R * 0.3, '#6b4028', 0.35, 1);
    marks = marks.filter(m => m.until > now);
    for (const m of marks) if (m.cold) { const [x, y] = at(m.x, m.z), p = 1 - (m.until - now) / m.life; if (m.x2 !== undefined) { const [x2, y2] = at(m.x2, m.z2!); g.globalAlpha = 0.25 + p * 0.45; g.strokeStyle = '#dcebf7'; g.lineCap = 'round'; g.lineWidth = m.r * k * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); g.globalAlpha = 1; } else { disc(x, y, m.r * k, '#dcebf7', 0.16); disc(x, y, m.r * k * p, '#dcebf7', 0.3); disc(x, y, m.r * k, '#ffffff', 0.95, 2.5); } }
    const es = [...sim!.entities].sort((a, b) => a.z - b.z), u = k * 0.034;
    for (const m of marks) if (!m.cold && m.x2 !== undefined) { const [x, y] = at(m.x, m.z), [x2, y2] = at(m.x2, m.z2!), n = Math.ceil(Math.hypot(x2 - x, y2 - y) / (k * 0.24)); g.globalCompositeOperation = 'lighter'; for (let i = 0; i <= n; i++) { const q = i / n, w = Math.sin(now * 9 + i * 2.1); lick(x + (x2 - x) * q, y + (y2 - y) * q, k * 0.55, k * (1.3 + w * 0.3), w * k * 0.12, FIRE, 0.5 * Math.min(1, (m.until - now) * 2)); } g.globalCompositeOperation = 'source-over'; }
    for (const e of es) {
      const [x, y] = at(e.x, e.z), face = Math.sin(e.face) < 0 ? -1 : 1;
      g.globalAlpha = 0.5; g.fillStyle = '#000'; g.beginPath(); g.ellipse(x, y, k * (e.kind === 'boss' ? 1.3 : 0.45), k * (e.kind === 'boss' ? 0.6 : 0.2), 0, 0, 7); g.fill(); g.globalAlpha = 1;
      if (e.kind === 'witch' || e.kind === 'demon') witch(x, y, u * (e.kind === 'demon' ? 1.25 : 1), 0.9); else if (e.kind === 'skull') skull(x, y - k * 0.8, u * 0.75); else if (e.kind === 'hound') hound(x, y, u, face);
      else if (e.kind === 'arsonist' || e.kind === 'magus') { skull(x, y - k * 1.3, u * 0.9); g.fillStyle = '#240b10'; g.beginPath(); g.moveTo(x - k * 0.4, y); g.lineTo(x, y - k * 1.1); g.lineTo(x + k * 0.4, y); g.fill(); }
      else { const b = (e.kind === 'boss' ? 3 : e.kind === 'foe_b' ? 1.25 : 1) * k, sw = Math.sin(now * 5 + e.id) * b * 0.04; g.fillStyle = e.anim === 'die' ? '#3a3431' : '#20272d'; g.strokeStyle = '#8fa6b8'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - b * 0.34, y); g.lineTo(x - b * 0.2 + sw, y - b * 0.55); g.lineTo(x - b * 0.52 + sw * 2, y - b * 0.35); g.lineTo(x - b * 0.3 + sw, y - b * 1.05); g.quadraticCurveTo(x + face * b * 0.06 + sw, y - b * 1.62, x + face * b * 0.22 + sw, y - b * 1.2); g.lineTo(x + b * 0.32 + sw, y - b * 1.0); g.lineTo(x + b * 0.56 + sw * 2, y - b * 0.3); g.lineTo(x + b * 0.2 + sw, y - b * 0.55); g.lineTo(x + b * 0.3, y); g.lineTo(x, y - b * 0.12); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#eaf5ff'; g.fillRect(x - b * 0.16 + sw, y - b * 1.2, b * 0.09, b * 0.07); g.fillRect(x + b * 0.07 + sw, y - b * 1.2, b * 0.09, b * 0.07); if (e.burning > 0) { g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 3; i++) lick(x + (i - 1) * b * 0.25, y - b * 0.3, b * 0.4, b * (1 + 0.3 * Math.sin(now * 11 + i * 2 + e.id)), 0, FIRE, 0.35 * e.burning); g.globalCompositeOperation = 'source-over'; } }
      if (e.kind === 'boss') { const w = k * 3.4, by = y - k * 4.4; g.fillStyle = '#0b0706'; g.fillRect(x - w / 2, by, w, 6); g.fillStyle = '#dcebf7'; g.fillRect(x - w / 2, by, w * Math.max(0, e.hp / e.maxHp), 6); }
    }
    g.globalCompositeOperation = 'lighter';
    for (const m of marks) if (!m.cold && m.x2 === undefined) { const [x, y] = at(m.x, m.z), q = (m.until - now) / m.life; glow(x, y - k * 0.2, m.r * k * (1.5 - q * 0.4), '#ff5a14', q * 0.9); glow(x, y - k * 0.2, m.r * k * 0.6, '#fff1cf', q * q); }
    g.globalCompositeOperation = 'source-over'; void H;
  };
  /** Things the simulation announced and this view still has to show: walls, blasts and, in cold white, danger. */
  let offSim: (() => void) | null = null;
  let marks: { x: number; z: number; x2?: number; z2?: number; r: number; until: number; life: number; cold: boolean }[] = [];
  const note = (e: ArenaEvent): void => {
    const add = (p: Vec2, r: number, life: number, cold = false, to?: Vec2) => { marks.push({ x: p.x, z: p.z, x2: to?.x, z2: to?.z, r, life, until: performance.now() / 1000 + life, cold }); };
    if (e.t === 'telegraph') add(e.at, e.radius, e.time, true, e.shape === 'line' ? e.to : undefined); else if (e.t === 'wall') add(e.a, 0.4, e.life, false, e.b); else if (e.t === 'explosion' || e.t === 'bolt') add(e.at, e.radius, 0.4); else if (e.t === 'projectileEnd') add(e.at, 0.6, 0.2);
  };
  const loop = (): void => { raf = 0; if (paused || !sim || station !== 'arena') return; draw(); raf = requestAnimationFrame(loop); };
  const wake = (): void => { draw(); if (!raf) raf = requestAnimationFrame(loop); };
  addEventListener('resize', draw);
  return {
    async init(c, d, p) { cv = c; dogs = d.skills.find(s => /hound/.test(s.id)); const x = c.getContext('2d'); if (x) g = x; p(1, 'Ready'); draw(); },
    async goto(s) { station = s; wake(); },
    // No moving film without 3D: each caption gets one painted still.
    film: { play() { filming = true; station = 'altar'; ember = 0.4; draw(); }, seek(t) { filmT = t; ember = 0.2 + t / 70; station = t > 22 ? 'ascent' : 'altar'; level = Math.max(1, t * 1.4); draw(); }, stop() { filming = false; station = 'altar'; ember = 1; draw(); }, get time() { return filmT; }, get playing() { return filming; } }, ignite(a) { ember = a; draw(); }, setStage(_s: Stage, l) { level = l; draw(); }, showSkill() { /* stills only */ },
    arena: { bind(s) { if (sim !== s) { offSim?.(); offSim = s.on(note); } marks = []; sim = s; wake(); }, unbind() { offSim?.(); offSim = null; sim = null; marks = []; draw(); }, groundPoint(x, y) { if (!sim) return null; const k = scale(); return { x: (x - innerWidth / 2) / k, z: (y - oy()) / (k * 0.72) }; } },
    setQuality() { draw(); }, setPaused(p) { paused = p; if (!p) wake(); }, setVolume() { /* silent */ }, setInsets(px) { room = px; draw(); }, project: () => null,
    stats: () => ({ fps: 0, drawCalls: 0, particles: 0 }), dispose() { cancelAnimationFrame(raf); removeEventListener('resize', draw); },
  };
}
