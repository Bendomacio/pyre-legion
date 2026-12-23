import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { enhance, SU } from '../scene/materials';
import type { V3 } from '../core/math';
import manifest from '../assets/models.json';
export type Kind = 'witch' | 'demon' | 'hound' | 'arsonist' | 'skull' | 'magus' | 'foe_a' | 'foe_b' | 'boss' | 'comet';
export const KINDS: Kind[] = ['witch', 'demon', 'hound', 'arsonist', 'skull', 'magus', 'foe_a', 'foe_b', 'boss', 'comet'];
const files = import.meta.glob('../assets/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
interface MAsset { file: string; clips: Record<string, { seconds: number; loop: boolean }>; notes?: string; heightMeters?: number; }
const MAN = (manifest as unknown as { assets: Record<string, MAsset> }).assets;
export interface Clip { start: number; frames: number; dur: number; loop: boolean; }
/** One posed character for this frame. Everything is supplied by the timeline or the sim; nothing is remembered. */
export interface Pose { kind: Kind; p: V3; face: number; clip: string; t: number; clip2?: string; t2?: number; mix?: number; scale?: number; tilt?: number; roll?: number; burn?: number; ash?: number; seed?: number; pal?: number; glow?: number; }
const FPS = 30;
class Model {
  mesh: T.InstancedMesh; parts: T.InstancedMesh[] = []; clips = new Map<string, Clip>(); sockets = new Map<string, Float32Array>(); n = 0; real: boolean; use = 0; cap: number;
  team = { value: new T.Vector3() }; matte = { value: 0 }; /** boss and magus: 0 solid, 1 an opening around the player. Others keep the plain rule (-1) */ veil = { value: -1 }; fx: T.InstancedBufferAttribute; an: T.InstancedBufferAttribute; height = 1.8; tex: T.DataTexture; bones = 1; rows = 1;
  constructor(public kind: Kind, geo: T.BufferGeometry, mat: T.MeshStandardMaterial, tex: T.DataTexture, bones: number, cap: number, real: boolean) {
    this.cap = cap; this.real = real; this.tex = tex; this.bones = bones; this.rows = tex.image.height;
    this.fx = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.an = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.fx.usage = this.an.usage = T.DynamicDrawUsage;
    this.mesh = this.part(geo, mat);
  }
  /** One drawn piece (body, cloth). All pieces of a character share the pose, the instances and the bone texture. */
  part(geo: T.BufferGeometry, mat: T.MeshStandardMaterial): T.InstancedMesh {
    const kind = this.kind, cap = this.cap, n0 = this.parts.length; geo.setAttribute('iFx', this.fx); geo.setAttribute('iAn', this.an);
    const u = { tBone: { value: this.tex }, uTeam: this.team, uMatte: this.matte, uVeil: this.veil, uSelf: { value: kind === 'witch' || kind === 'demon' ? 1 : 0 } };
    const pars = 'attribute vec4 skinIndex,skinWeight,iAn; uniform highp sampler2D tBone; varying float vGl; mat4 bM(float b,float r){ int x=int(b+.5)*3,y=int(r+.5); vec4 a=texelFetch(tBone,ivec2(x,y),0),c=texelFetch(tBone,ivec2(x+1,y),0),d=texelFetch(tBone,ivec2(x+2,y),0); return mat4(a.x,c.x,d.x,0.,a.y,c.y,d.y,0.,a.z,c.z,d.z,0.,a.w,c.w,d.w,1.); } mat4 bR(float r){ return bM(skinIndex.x,r)*skinWeight.x+bM(skinIndex.y,r)*skinWeight.y+bM(skinIndex.z,r)*skinWeight.z+bM(skinIndex.w,r)*skinWeight.w; } mat4 bF(float f){ float a=floor(f); return bR(a)*(1.-(f-a))+bR(a+1.)*(f-a); } mat4 gSk;';
    const calc = 'gSk=bF(iAn.x); if(iAn.z>.001) gSk=gSk*(1.-iAn.z)+bF(iAn.y)*iAn.z;';
    mat.userData = { ...mat.userData, u, vPars: pars, fPars: 'varying float vGl; uniform vec3 uTeam;', key: 'actor', fEmis: 'if(vFx.w>.5&&vFx.w<1.5){ float el=dot(totalEmissiveRadiance,vec3(.45,.45,.1)); totalEmissiveRadiance=fireRamp(clamp(sqrt(el)*.52,0.,1.),1.)*min(1.,el*3.)*.9; } totalEmissiveRadiance*=vGl; totalEmissiveRadiance+=uTeam*pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.)*(1.-smoothstep(0.,.3,vFx.y));' + ((mat.userData.fEmis as string) ?? '') };
    enhance(mat, { rt: .55, wrap: .3, rim: 2.6, fx: true });
    const base = mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile = (s, r) => { base(s, r); s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `${calc} vGl=iAn.w; vec3 objectNormal=normalize(mat3(gSk)*normal);`).replace('#include <begin_vertex>', 'vec3 transformed=(gSk*vec4(position,1.)).xyz;'); };
    const mesh = new T.InstancedMesh(geo, mat, cap); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; if (n0) mesh.instanceMatrix = this.parts[0].instanceMatrix; else mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.count = 0; mesh.name = kind + (n0 || ''); this.parts.push(mesh); const cut = mat.alphaTest > 0 ? { map: mat.map, alphaTest: mat.alphaTest, side: T.DoubleSide } : {};
    const depth = (m: T.Material) => { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u, { tNoise: SU.tNoise }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars.replace('varying float vGl;', '')} attribute vec4 iFx; varying vec4 vFx; varying vec3 vOp;`).replace('#include <begin_vertex>', `${calc} vFx=iFx; vOp=position; vec3 transformed=(gSk*vec4(position,1.)).xyz;`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tNoise; varying vec4 vFx; varying vec3 vOp;').replace('#include <map_fragment>', '#include <map_fragment>\n if(vFx.y>.001){ float dn=texture2D(tNoise,vOp.xy*.31+vOp.z*.27+vFx.z).r*.7+texture2D(tNoise,vOp.zy*1.1+vFx.z).g*.3; if(dn<(vFx.y*1.12-.04)*.55+.23) discard; }'); }; m.customProgramCacheKey = () => `actorD${mat.alphaTest > 0}`; return m; };
    mesh.customDepthMaterial = depth(new T.MeshDepthMaterial(cut)); mesh.customDistanceMaterial = depth(new T.MeshDistanceMaterial(cut)); return mesh;
  }
  setupLods(simplify: boolean) { for (const m of this.parts) this.lods(m, simplify); }
  private lods(mesh: T.InstancedMesh, simplify: boolean) {
    const g = mesh.geometry, ix = g.index, lod: [number, number][] = []; if (!ix) return;
    const src = new Uint32Array(ix.array); const parts = [src]; if (simplify && MeshoptSimplifier.supported) for (const k of [.32, .1]) { const [r] = MeshoptSimplifier.simplify(src, new Float32Array(g.attributes.position.array), 3, Math.floor(src.length * k / 3) * 3, .035); parts.push(new Uint32Array(r)); }
    const all = new Uint32Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); lod.push([o, p.length]); o += p.length; } g.setIndex(new T.BufferAttribute(all, 1));
    const last = lod[lod.length - 1]; mesh.onBeforeRender = () => { const l = lod[Math.min(this.use, lod.length - 1)]; g.setDrawRange(l[0], l[1]); }; mesh.onBeforeShadow = () => { const l = this.use > 0 ? last : lod[Math.min(1, lod.length - 1)]; g.setDrawRange(l[0], l[1]); }; mesh.onAfterShadow = () => g.setDrawRange(lod[0][0], lod[0][1]); g.setDrawRange(...lod[0]);
  }
  clip(name: string): Clip { return this.clips.get(name) ?? (ALT[name] ?? []).map((n) => this.clips.get(n)).find((x) => x) ?? this.clips.get('idle') ?? this.clips.values().next().value!; }
  row(name: string, t: number) { const c = this.clip(name), f = t * FPS, n = c.frames - 1; if (n <= 0) return c.start; return c.start + (c.loop ? ((f % n) + n) % n : Math.min(Math.max(f, 0), n - .001)); }
}
/** First match wins, so a model can name its clips its own way. */
const ALT: Record<string, string[]> = { idle: ['fly', 'walk'], move: ['run', 'walk', 'fly'], run: ['walk', 'move'], attack: ['bite', 'throw', 'slam', 'cast', 'leap'], cast: ['throw', 'attack', 'channel', 'slam'], command: ['cast', 'attack'], die: ['death'], rise: ['spawn', 'cast'], plant: ['cast'], wall: ['cast'], catch: ['channel', 'cast'], sky: ['channel', 'cast'], leap: ['attack', 'run'] };
const SOCK: Record<string, string[]> = { palm: ['palm_l', 'hand_l', 'hand_l_socket', 'hand_r'], tip: ['staff_tip', 'hand_r_socket', 'hand_r'], hand_l: ['palm_l', 'hand_l_socket', 'bomb', 'throw_hand'], hand_r: ['palm_r', 'hand_r_socket', 'bomb'], crown_fire: ['halo_center', 'crown', 'head_top', 'head', 'head_fire'] };
const CAP: Record<Kind, number> = { witch: 1, demon: 1, hound: 8, arsonist: 14, skull: 40, magus: 2, foe_a: 190, foe_b: 48, boss: 1, comet: 4 };
const BORROW: Partial<Record<Kind, [Kind, number]>> = { demon: ['witch', 1.25] };
const m4 = new T.Matrix4(), mb = new T.Matrix4(), v = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler(0, 0, 0, 'YXZ'), sc = new T.Vector3();
export class Actors {
  group = new T.Group(); models = new Map<Kind, Model>(); byKind = new Map<Kind, Pose[]>();
  /** Loads one character, or swaps it for a better version already on screen. A kind with no file of its own yet is skipped: see BORROW. */
  async load(kind: Kind, small: boolean, upload?: (t: T.Texture) => void) {
    const url = (small ? files[`../assets/${kind}_s.glb`] : undefined) ?? files[`../assets/${kind}.glb`]; if (!url) return; await MeshoptSimplifier.ready; const m = await this.fromGltf(this.loader, kind, url), old = this.models.get(kind); if (upload) for (const x of m.parts) { const mt = x.material as T.MeshStandardMaterial; for (const t of new Set([mt.map, mt.normalMap, mt.roughnessMap, mt.emissiveMap])) if (t) { upload(t); await new Promise((r) => setTimeout(r, 0)); } } m.team.value.copy(old?.team.value ?? m.team.value); this.models.set(kind, m); this.group.add(...m.parts); if (old) this.drop(old);
  }
  has(kind: Kind) { return !!files[`../assets/${kind}.glb`]; }
  private drop(m: Model) { for (const x of m.parts) { this.group.remove(x); const mt = x.material as T.MeshStandardMaterial; for (const t of [mt.map, mt.normalMap, mt.roughnessMap, mt.metalnessMap, mt.emissiveMap, mt.aoMap]) t?.dispose(); mt.dispose(); x.geometry.dispose(); x.dispose(); } m.tex.dispose(); }
  private loader = new GLTFLoader();
  /** The model that draws this kind, and how much bigger it is drawn when it is a stand-in from the same family. */
  private who(k: Kind): [Model | undefined, number] { const m = this.models.get(k); if (m) return [m, 1]; const b = BORROW[k]; return b ? [this.models.get(b[0]), b[1]] : [undefined, 1]; }
  private async fromGltf(L: GLTFLoader, kind: Kind, url: string) {
    const g = await L.loadAsync(url); g.scene.updateMatrixWorld(true); let sk: T.SkinnedMesh | null = null, plain: T.Mesh | null = null; const extra: T.SkinnedMesh[] = []; g.scene.traverse((o) => { if ((o as T.SkinnedMesh).isSkinnedMesh) { if (sk) extra.push(o as T.SkinnedMesh); else sk = o as T.SkinnedMesh; } else if ((o as T.Mesh).isMesh) plain ??= o as T.Mesh; });
    const src = (sk ?? plain)! as T.Mesh; const geo = src.geometry.clone(); const mat = (src.material as T.MeshStandardMaterial).clone(); mat.envMapIntensity = 0; const info = MAN[kind]; const names = g.animations.map((a) => a.name);
    const doors = g.animations.find((a) => a.name === 'doors_open'); const total = Math.max(2, (doors ? 2 : 1) * g.animations.reduce((s, a) => s + Math.ceil(a.duration * FPS) + 2, 0)); const bones = sk ? (sk as T.SkinnedMesh).skeleton.bones.length : 1; const data = new Float32Array(bones * 3 * total * 4); const socks: T.Object3D[] = []; const want = new Set<string>([...(((info as unknown) as { sockets?: string[] })?.sockets ?? [])]); g.scene.traverse((o) => { if (want.has(o.name)) socks.push(o); }); const sd = new Map(socks.map((s) => [s.name, new Float32Array(total * 3)]));
    if (!sk) { const n = geo.attributes.position.count; geo.applyMatrix4(src.matrixWorld); geo.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(n * 4), 4)); const w = new Float32Array(n * 4); for (let i = 0; i < n; i++) w[i * 4] = 1; geo.setAttribute('skinWeight', new T.BufferAttribute(w, 4)); }
    const mix = new T.AnimationMixer(g.scene); const clips = new Map<string, Clip>(); let row = 0;
    const put = (r: number) => { g.scene.updateMatrixWorld(true); if (sk) { const S = (sk as T.SkinnedMesh).skeleton, bind = (sk as T.SkinnedMesh).bindMatrix; for (let b = 0; b < bones; b++) { mb.multiplyMatrices(S.bones[b].matrixWorld, S.boneInverses[b]).multiply(bind); const x = mb.elements, o = (r * bones + b) * 12; data.set([x[0], x[4], x[8], x[12], x[1], x[5], x[9], x[13], x[2], x[6], x[10], x[14]], o); } } else data.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], r * 12); for (const s of socks) { v.setFromMatrixPosition(s.matrixWorld); sd.get(s.name)!.set([v.x, v.y, v.z], r * 3); } };
    if (!g.animations.length) { put(0); put(1); clips.set('idle', { start: 0, frames: 1, dur: 1, loop: true }); }
    // the boss: every clip a second time with his chest doors burst open, for phase two
    const takes = g.animations.map((a) => ({ a, open: false })); if (doors) for (const a of g.animations) if (a !== doors && a.name !== 'phase2') takes.push({ a, open: true });
    for (const { a, open } of takes) { const n = Math.max(1, Math.ceil(a.duration * FPS - .05)) + 1; mix.stopAllAction(); const act = mix.clipAction(a); act.reset().play(); const od = open && doors ? mix.clipAction(doors) : null; od?.reset().play(); for (let i = 0; i < n; i++) { act.time = Math.min(i / (n - 1) * a.duration, a.duration - 1e-4); if (od) od.time = doors!.duration - 1e-4; mix.update(0); put(row + i); } put(row + n); clips.set(a.name + (open ? '_open' : ''), { start: row, frames: n, dur: a.duration, loop: info?.clips?.[a.name]?.loop ?? /idle|run|walk|fly|move/.test(a.name) }); row += n + 1; }
    void names; const tex = new T.DataTexture(data, bones * 3, total, T.RGBAFormat, T.FloatType); tex.needsUpdate = true; const m = new Model(kind, geo, mat, tex, bones, CAP[kind], true); m.clips = clips; m.sockets = sd; for (const x of extra) { const em = (x.material as T.MeshStandardMaterial).clone(); em.envMapIntensity = 0; m.part(x.geometry.clone(), em); } geo.computeBoundingBox(); m.height = geo.boundingBox!.max.y; m.setupLods(true); return m;
  }
  /** World position of a named socket for a pose, so fire can sit exactly on a hand or in a mouth. */
  socket(p: Pose, name: string, fallback: V3 = [0, 1, 0]): V3 {
    const [m, bs] = this.who(p.kind); const d = m?.sockets.get(name) ?? (SOCK[name] ?? []).map((n) => m?.sockets.get(n)).find((x) => x); let l: V3 = fallback; if (m && d) { const g = (r: number, k: number) => { const i = Math.floor(r), f = r - i; return d[i * 3 + k] * (1 - f) + d[(i + 1) * 3 + k] * f; }; const r = m.row(p.clip, p.t); l = [g(r, 0), g(r, 1), g(r, 2)]; if (p.clip2 && p.mix) { const r2 = m.row(p.clip2, p.t2 ?? 0), k = p.mix; l = [l[0] * (1 - k) + g(r2, 0) * k, l[1] * (1 - k) + g(r2, 1) * k, l[2] * (1 - k) + g(r2, 2) * k]; } }
    this.matrix(p, bs); v.set(l[0], l[1], l[2]).applyMatrix4(m4); return [v.x, v.y, v.z];
  }
  private matrix(p: Pose, k = 1) { const s = (p.scale ?? 1) * k; e.set(p.tilt ?? 0, p.face, p.roll ?? 0); m4.compose(v.set(p.p[0], p.p[1], p.p[2]), q.setFromEuler(e), sc.set(s, s, s)); }
  /** Edge light by side: player orange, legion crimson, foes cold. Only used from the arena camera. */
  veils(v: { boss: number; magus: number }) { for (const k of ['boss', 'magus'] as const) { const m = this.models.get(k); if (m) m.veil.value = v[k]; } }
  teams(k: number, foeRim = 0) { for (const [kind, m] of this.models) { const foe = kind.startsWith('foe') || kind === 'boss', c: V3 = kind === 'witch' || kind === 'demon' ? [2.6, 1.0, .26] : foe ? [.17, .30, .46] : [1.5, .05, .14], q = foe ? Math.max(k, foeRim) : k; m.team.value.set(c[0] * q, c[1] * q, c[2] * q); m.matte.value = foe ? k : 0; } }
  draw(poses: Pose[], cam: V3) {
    for (const m of this.models.values()) { m.n = 0; m.use = 2; }
    for (const p of poses) { const [m, bs] = this.who(p.kind); if (!m || m.n >= m.cap || (p.ash ?? 0) >= 1) continue; const i = m.n++; this.matrix(p, bs); m.mesh.setMatrixAt(i, m4); m.fx.setXYZW(i, p.burn ?? 0, p.ash ?? 0, p.seed ?? 0, p.pal ?? 0); m.an.setXYZW(i, m.row(p.clip, p.t), p.clip2 ? m.row(p.clip2, p.t2 ?? 0) : 0, p.clip2 ? p.mix ?? 0 : 0, p.glow ?? 1); const d = Math.hypot(p.p[0] - cam[0], p.p[1] - cam[1], p.p[2] - cam[2]); const l = d < 9 || p.kind === 'witch' ? 0 : d < 30 ? 1 : 2; if (l < m.use) m.use = l; }
    for (const m of this.models.values()) { for (const x of m.parts) { x.count = m.n; x.visible = m.n > 0; } if (m.n) { m.mesh.instanceMatrix.needsUpdate = true; m.fx.needsUpdate = true; m.an.needsUpdate = true; } }
  }
}
