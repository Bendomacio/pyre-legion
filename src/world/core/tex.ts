import * as T from 'three';
import { FSV, HASH, NOISE } from '../../shaders/common';
const urls = import.meta.glob('../assets/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export type BookKey = 'tFlame' | 'tWall' | 'tOrb' | 'tBlastF' | 'tBlastA' | 'tBlastL';
const FILE: Record<BookKey, string> = { tFlame: 'flame_fire', tWall: 'wall_fire', tOrb: 'orb_fire', tBlastF: 'blast_fire', tBlastA: 'blast_alpha', tBlastL: 'blast_light' };
/** Flipbooks baked from our own 3D combustion simulation (not hand-painted, not from the game). One channel each, loaded one after another to keep the decode peak low. */
export async function loadBook(r: T.WebGLRenderer, k: BookKey, half: boolean): Promise<T.Texture> {
  const im = await new T.ImageLoader().loadAsync(urls[`../assets/${FILE[k]}${half ? '_s' : ''}.webp`]); try { await im.decode(); } catch { /* decoded on upload instead */ }
  const t = new T.Texture(im); t.format = T.RedFormat; t.colorSpace = T.NoColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; r.initTexture(t); t.onUpdate = null; return t;
}
const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), scn = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; scn.add(quad);
export function pass(r: T.WebGLRenderer, m: T.ShaderMaterial, to: T.WebGLRenderTarget | null, clear = false) { quad.material = m; r.setRenderTarget(to); if (clear) r.clear(); r.render(scn, cam); }
export const fsMat = (frag: string, uniforms: Record<string, T.IUniform>, o: Partial<T.ShaderMaterialParameters> = {}) => new T.ShaderMaterial({ vertexShader: FSV, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
export function bake(r: T.WebGLRenderer, size: number, frag: string, o: { half?: boolean; srgb?: boolean; uniforms?: Record<string, T.IUniform>; wrap?: boolean; w?: number } = {}) {
  const t = new T.WebGLRenderTarget(o.w ?? size, size, { type: o.half ? T.HalfFloatType : T.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: 8, wrapS: o.wrap === false ? T.ClampToEdgeWrapping : T.RepeatWrapping, wrapT: o.wrap === false ? T.ClampToEdgeWrapping : T.RepeatWrapping });
  const m = fsMat(HASH + NOISE + 'varying vec2 vUv;' + frag, o.uniforms ?? {}); pass(r, m, t); m.dispose(); r.setRenderTarget(null); return t;
}
/** Tiling gradient-noise fbm, four independent channels. */
export const noiseTex = (r: T.WebGLRenderer) => bake(r, 512, /* glsl */`
vec2 g2(vec2 i,float P,float s){ i=mod(i,P); float a=h21(i+s*17.3)*6.2831; return vec2(cos(a),sin(a)); }
float pn(vec2 p,float P,float s){ vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(dot(g2(i,P,s),f),dot(g2(i+vec2(1,0),P,s),f-vec2(1,0)),u.x),mix(dot(g2(i+vec2(0,1),P,s),f-vec2(0,1)),dot(g2(i+vec2(1,1),P,s),f-vec2(1,1)),u.x),u.y); }
float fb(vec2 u,float P,float s){ float a=.62,r=0.; for(int i=0;i<6;i++){ r+=a*pn(u*P,P,s+float(i)); P*=2.; a*=.52; } return clamp(r*.95+.5,0.,1.); }
void main(){ gl_FragColor=vec4(fb(vUv,4.,1.),fb(vUv,5.,9.),fb(vUv,6.,21.),fb(vUv,8.,33.)); }`);
/** Tiling rough stone: rgb unused detail heights, a = height; used triplanar on ruins. */
export const stoneTex = (r: T.WebGLRenderer, n: T.Texture) => bake(r, 1024, /* glsl */`uniform sampler2D tN; 
float H(vec2 u){ float a=texture2D(tN,u).r,b=texture2D(tN,u*3.).g,c=texture2D(tN,u*8.).b; float pit=smoothstep(.36,.30,texture2D(tN,u*6.+.3).a)*.35; float strata=texture2D(tN,vec2(u.x*1.,u.y*4.)).b; return a*.42+b*.2+c*.12+strata*.26-pit; }
void main(){ float e=1./1024.; float h=H(vUv); vec2 d=vec2(H(vUv+vec2(e,0))-H(vUv-vec2(e,0)),H(vUv+vec2(0,e))-H(vUv-vec2(0,e)))*30.; gl_FragColor=vec4(clamp(.5-d*.5,0.,1.),h,1.); }`, { uniforms: { tN: { value: n } } });
