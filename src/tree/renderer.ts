/** Raw WebGL2 drawing. Holds GPU state only; every decision is made in index.ts. */
import { edgePoint, isAsc, Kind, type Edge, type Tree } from './graph';
import type { Plan } from './plan';
import { EDGES, EMBLEM, FLAMES, NODES, RINGS, SPARKS, TEXT, THREAD } from './shaders';

/** Drawn radius in tree units by Kind. The ascendancy is deliberately larger than PoB draws it. */
export const RADIUS = [27, 23, 48, 78, 46, 92, 40, 46, 82];
export const ATLAS = 2048, MAX_SPARKS = 512, TEX_W = 128;

interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; }
interface Batch { vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number; cap: number; }

/** Splits an edge into [p0 p1 | n0 n1 | t0 t1] pieces whose error stays under a tenth of a unit. */
export function segments(t: Tree, e: Edge, reverse: boolean, tail: [number, number], out: number[]): void {
  const n = e.arc ? Math.max(2, Math.ceil(Math.abs(e.arc.sweep) / (2 * Math.acos(1 - 0.08 / e.arc.r)))) : 1;
  const dx = t.x[e.b] - t.x[e.a], dy = t.y[e.b] - t.y[e.a], l = Math.hypot(dx, dy) || 1;
  const at = (s: number): number[] => {
    const u = reverse ? 1 - s : s, [x, y] = edgePoint(t, e, u);
    if (!e.arc) return [x, y, -dy / l, dx / l];
    return [x, y, (x - e.arc.cx) / e.arc.r, (y - e.arc.cy) / e.arc.r];
  };
  let a = at(0);
  for (let i = 1; i <= n; i++) { const b = at(i / n); out.push(a[0], a[1], b[0], b[1], a[2], a[3], b[2], b[3], (i - 1) / n, i / n, tail[0], tail[1]); a = b; }
}

export interface Frame {
  cx: number; cy: number; k: number; dpr: number; time: number; dim: number;
  flames: Float32Array; flameCount: number; rings: Float32Array; ringCount: number; text: Float32Array; textCount: number;
  ascPoints: number; ascLit: Float32Array; wake: number;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  gpuMs = 0;
  private progs: Record<string, Prog> = {}; private edges: Batch; private nodes: Batch; private thread: Batch; private flames: Batch; private sparks: Batch; private rings: Batch; private text: Batch;
  private empty: WebGLVertexArrayObject; private nodeTex: WebGLTexture; private flagTex: WebGLTexture; private stepTex: WebGLTexture; private atlas: WebGLTexture;
  private texH: number; private timer: any; private query: WebGLQuery | null = null;

  constructor(readonly canvas: HTMLCanvasElement, private tree: Tree) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl; this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    for (const [name, src] of Object.entries({ EMBLEM, EDGES, NODES, THREAD, FLAMES, SPARKS, RINGS, TEXT })) this.progs[name] = this.link(name, src[0], src[1]);
    this.empty = gl.createVertexArray()!;
    this.edges = this.batch([4, 4, 4]); this.nodes = this.batch([4]); this.thread = this.batch([4, 4, 4]);
    this.flames = this.batch([4, 4]); this.sparks = this.batch([4, 4]); this.rings = this.batch([4]); this.text = this.batch([4, 4, 4]);
    const seg: number[] = [];
    for (const e of tree.edges) segments(tree, e, false, [e.a, e.b], seg);
    this.fill(this.edges, Float32Array.from(seg), seg.length / 12, gl.STATIC_DRAW);
    const nd = new Float32Array(tree.count * 4);
    for (let i = 0; i < tree.count; i++) nd.set([tree.x[i], tree.y[i], tree.kind[i], RADIUS[tree.kind[i]]], i * 4);
    this.fill(this.nodes, nd, tree.count, gl.STATIC_DRAW);
    this.fill(this.sparks, new Float32Array(MAX_SPARKS * 8).fill(-1e3), MAX_SPARKS, gl.DYNAMIC_DRAW);
    this.texH = Math.ceil(tree.count / TEX_W);
    this.nodeTex = this.texture(gl.RGBA8, TEX_W, this.texH, gl.NEAREST); this.flagTex = this.texture(gl.RGBA8, TEX_W, this.texH, gl.NEAREST);
    this.stepTex = this.texture(gl.RGBA32F, 256, 2, gl.NEAREST); this.atlas = this.texture(gl.RG8, ATLAS, ATLAS, gl.LINEAR);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  setPlan(plan: Plan): void {
    const seg: number[] = [];
    plan.steps.forEach((s, i) => { if (s.edge >= 0) { const e = this.tree.edges[s.edge]; segments(this.tree, e, e.b !== s.node, [i, e.len], seg); } });
    this.fill(this.thread, Float32Array.from(seg), seg.length / 12, this.gl.STATIC_DRAW);
  }
  setNodes(light: Uint8Array): void { this.upload(this.nodeTex, light, TEX_W, this.texH); }
  setFlags(flags: Uint8Array): void { this.upload(this.flagTex, flags, TEX_W, this.texH); }
  setSteps(data: Float32Array): void { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.stepTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 2, gl.RGBA, gl.FLOAT, data); }
  setSpark(i: number, d: Float32Array): void { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.sparks.buf); gl.bufferSubData(gl.ARRAY_BUFFER, i * 32, d); }
  setGlyphs(x: number, y: number, src: HTMLCanvasElement, w: number, h: number): void {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.atlas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RG, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  draw(f: Frame): void {
    const gl = this.gl, { width: W, height: H } = this.canvas;
    if (this.query && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) this.gpuMs = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(this.query); this.query = null;
    }
    const timed = this.timer && !this.query; if (timed) { this.query = gl.createQuery()!; gl.beginQuery(this.timer.TIME_ELAPSED_EXT, this.query); }
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const use = (n: string, dim = f.dim): Prog => {
      const g = this.progs[n]; gl.useProgram(g.p); gl.uniform4f(g.u.uView, f.cx, f.cy, f.k * f.dpr, f.dpr); gl.uniform2f(g.u.uRes, W, H); gl.uniform1f(g.u.uTime, f.time); gl.uniform1f(g.u.uDim, dim); return g;
    };
    const bind = (g: Prog, name: string, unit: number, tex: WebGLTexture): void => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(g.u[name], unit); };
    const put = (b: Batch, n = b.count): void => { if (n) { gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); } };
    let g = use('EMBLEM'); gl.uniform1f(g.u.uPoints, f.ascPoints); gl.uniform1fv(g.u.uAsc, f.ascLit); gl.uniform1f(g.u.uWake, f.wake);
    gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    g = use('EDGES'); bind(g, 'uNodes', 0, this.nodeTex); put(this.edges);
    g = use('THREAD'); bind(g, 'uSteps', 0, this.stepTex); put(this.thread);
    g = use('NODES'); bind(g, 'uNodes', 0, this.nodeTex); bind(g, 'uFlags', 1, this.flagTex); put(this.nodes);
    if (f.flameCount) { this.fill(this.flames, f.flames, f.flameCount, gl.DYNAMIC_DRAW); use('FLAMES'); put(this.flames); }
    use('SPARKS'); put(this.sparks);
    if (f.ringCount) { this.fill(this.rings, f.rings, f.ringCount, gl.DYNAMIC_DRAW); use('RINGS', 1); put(this.rings); }
    if (f.textCount) { this.fill(this.text, f.text, f.textCount, gl.DYNAMIC_DRAW); g = use('TEXT', 1); bind(g, 'uAtlas', 0, this.atlas); put(this.text); }
    gl.bindVertexArray(null);
    if (timed) gl.endQuery(this.timer.TIME_ELAPSED_EXT);
  }
  dispose(): void { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }

  private link(name: string, vs: string, fs: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`tree shader ${name}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`tree shader ${name}: ${gl.getProgramInfoLog(p)}`);
    const u: Prog['u'] = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, nm); }
    return { p, u };
  }
  private batch(layout: number[]): Batch {
    const gl = this.gl, vao = gl.createVertexArray()!, buf = gl.createBuffer()!, stride = layout.reduce((a, b) => a + b) * 4;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let off = 0; layout.forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(i, 1); off += size * 4; });
    gl.bindVertexArray(null); return { vao, buf, count: 0, cap: 0 };
  }
  private fill(b: Batch, data: Float32Array, count: number, usage: number): void {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); b.count = count;
    if (usage === gl.DYNAMIC_DRAW && b.cap >= data.byteLength) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    else { gl.bufferData(gl.ARRAY_BUFFER, data, usage); b.cap = data.byteLength; }
  }
  private texture(fmt: number, w: number, h: number, filter: number): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
  }
  private upload(t: WebGLTexture, d: Uint8Array, w: number, h: number): void { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); }
}
export const radiusOf = (t: Tree, i: number): number => RADIUS[t.kind[i]];
export const flameSize = (t: Tree, i: number): number => (t.kind[i] === Kind.Notable || t.kind[i] === Kind.Keystone || t.kind[i] === Kind.AscNotable ? 1 : isAsc(t.kind[i]) ? 0.4 : 0);
