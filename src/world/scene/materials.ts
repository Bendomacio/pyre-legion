import * as T from 'three';
import { HASH, RAMP } from '../../shaders/common';
export const LS = 80; // metres covered by the top-down light and scorch maps
/** Uniforms every surface shares. */
export const SU: Record<string, T.IUniform> = {
  tLight: { value: null }, tMarks: { value: null }, tNoise: { value: null }, tStone: { value: null }, tRefl: { value: null }, uLS: { value: LS }, uT: { value: 0 }, uLT: { value: 1 / 512 },
  uPL: { value: Array.from({ length: 6 }, () => new T.Vector4(0, -99, 0, 1)) }, uPC: { value: Array.from({ length: 6 }, () => new T.Vector3()) },
  uMoonDir: { value: new T.Vector3(-.30, .36, -.90).normalize() }, uRim: { value: new T.Vector3(.10, .155, .215) }, uSkyL: { value: new T.Vector3(0, 0, 0) }, uSeam: { value: 0 }, uVP: { value: new T.Vector2(1, 1) }, uPeek: { value: new T.Vector4() }, uPeekZ: { value: 0 },
};
const LIGHT_FN = /* glsl */`
uniform sampler2D tLight,tMarks,tNoise,tStone,tRefl; uniform float uLS,uT,uLT,uSeam; uniform vec4 uPL[6]; uniform vec3 uPC[6]; uniform vec3 uMoonDir,uRim,uSkyL; uniform vec2 uVP; varying vec3 vWp;
${HASH}${RAMP}
float gSpec(vec3 n,vec3 v,vec3 l,float r){ vec3 h=normalize(v+l); float a=max(r*r,.004),d=max(dot(n,h),0.); float q=d*d*(a*a-1.)+1.; return min(a*a/(3.1416*q*q)*max(dot(n,l),0.)*.25/max(.08,dot(l,h)*dot(l,h)),40.); }
void pyreLight(vec3 n,vec3 v,vec3 alb,float rough,float rt,float wrap,inout vec3 dif,inout vec3 spc){
 vec2 u=vWp.xz/uLS+.5; float inb=step(abs(u.x-.5),.495)*step(abs(u.y-.5),.495); float ha=exp(-max(vWp.y,0.)*.13);
 if(inb>0.){ vec3 c=textureLod(tLight,u,0.).rgb; float e=uLT*2.; vec3 W=vec3(.4,.5,.1); vec2 g=vec2(dot(textureLod(tLight,u+vec2(e,0),0.).rgb-textureLod(tLight,u-vec2(e,0),0.).rgb,W),dot(textureLod(tLight,u+vec2(0,e),0.).rgb-textureLod(tLight,u-vec2(0,e),0.).rgb,W));
  float lum=dot(c,W)+1e-4; vec3 l=normalize(vec3(g.x/lum*5.,.55,g.y/lum*5.)); float d=max((dot(n,l)+wrap)/(1.+wrap),0.); dif+=alb*c*ha*rt*(.22+.78*d); spc+=c*ha*rt*gSpec(n,v,l,max(rough,.16))*.05; }
 for(int i=0;i<6;i++){ vec3 d=uPL[i].xyz-vWp; float D=dot(d,d); float w=max(0.,1.-D/(uPL[i].w*uPL[i].w)); if(w<=0.) continue; vec3 l=d/sqrt(D+1e-4); float f=w*w/(1.+D*8./(uPL[i].w*uPL[i].w)); vec3 c=uPC[i]*f; dif+=alb*c*max((dot(n,l)+wrap)/(1.+wrap),0.)*(1.-rt*.8); spc+=c*gSpec(n,v,l,max(rough,.12))*.05; }
 dif+=alb*uSkyL*(.35+.65*max(n.y,0.));
}`;
/** The witch only. Polished metal gets something to mirror: moon, sky, a warm key panel, a cool edge strip and the fires on the horizon. Pale hair and skin keep their own colour under orange light. */
const SELF = /* glsl */`
 if(uSelf>.5){ vec3 W3=vec3(.3,.6,.1); float al=dot(diffuseColor.rgb,W3),pale=smoothstep(.10,.30,al)*(1.-metalnessFactor)*(1.-vFx.x); vec3 D=reflectedLight.directDiffuse; reflectedLight.directDiffuse=mix(D,diffuseColor.rgb*dot(D,W3)/max(al,.03)*vec3(.94,1.,1.08),pale*.9);
  vec3 r=reflect(-wv,wn),rv=normalize((viewMatrix*vec4(r,0.)).xyz); vec3 e=vec3(.05,.08,.13)*smoothstep(-.1,.9,r.y); e+=vec3(.75,1.,1.4)*pow(max(dot(r,uMoonDir),0.),24.); float sf=roughnessFactor*.35;
  e+=vec3(1.9,1.35,.75)*smoothstep(.80-sf,.97,dot(rv,normalize(vec3(-.55,.50,.67)))); e+=vec3(.45,.62,.9)*smoothstep(.10+sf,0.,abs(rv.x-.72))*smoothstep(-.6,.2,rv.y); float fl=texture2D(tNoise,vec2(atan(r.z,r.x)*.6,uT*.12)).g; e+=vec3(1.7,.62,.13)*exp(-pow((r.y+.14)*4.5,2.))*(.2+fl)*.9;
  reflectedLight.directSpecular+=e*diffuseColor.rgb*metalnessFactor*1.25; }`;
export interface EnhanceOpt { rt?: number; wrap?: number; rim?: number; fx?: boolean; triplanar?: number; ground?: boolean; cracks?: boolean; tint?: string; }
/** Adds our lighting (light map + point pool + moon rim), burning / dissolving and stone detail to a standard material. */
export function enhance<M extends T.MeshStandardMaterial>(m: M, o: EnhanceOpt = {}): M {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, SU, (m.userData.u as Record<string, T.IUniform>) ?? {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vOp; ${o.fx ? 'attribute vec4 iFx; varying vec4 vFx;' : ''} ${(m.userData.vPars as string) ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vWp=(inverse(viewMatrix)*mvPosition).xyz; vOp=position; ${o.fx ? 'vFx=iFx;' : ''}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${LIGHT_FN}\n varying vec3 vOp; ${o.fx ? 'varying vec4 vFx; uniform vec4 uPeek; uniform float uPeekZ,uSelf,uMatte,uVeil;' : ''} ${(m.userData.fPars as string) ?? ''}`);
    if (o.fx) f = f.replace('#include <map_fragment>', `#include <map_fragment>\n if(uPeek.w>0.&&uVeil>=0.){ if(uVeil>.003&&vViewPosition.z<uPeekZ+.3){ float kd=length((gl_FragCoord.xy/uVP-uPeek.xy)*vec2(uVP.x/uVP.y,1.))/(uPeek.z*1.12); if(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<uVeil*1.02*smoothstep(1.,.74,kd)) discard; } } else if(uPeek.w>0.&&uSelf<.5&&vViewPosition.z<uPeekZ-.7){ float kd=length((gl_FragCoord.xy/uVP-uPeek.xy)*vec2(uVP.x/uVP.y,1.))/uPeek.z; if(fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<.86*smoothstep(1.05,.6,kd)) discard; }\n float dn=texture2D(tNoise,vOp.xy*.31+vOp.z*.27+vFx.z).r*.7+texture2D(tNoise,vOp.zy*1.1+vFx.z).g*.3; float dCut=vFx.y*1.12-.04; if(vFx.y>.001&&dn<dCut*.55+.23) discard; float dEdge=vFx.y>.001?smoothstep(.07,0.,dn-(dCut*.55+.23)):0.; diffuseColor.rgb*=mix(1.,.12,smoothstep(0.,.35,vFx.y)); diffuseColor.rgb*=mix(1.,.35,vFx.x)*mix(1.,.42,uMatte);`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n roughnessFactor=mix(roughnessFactor*mix(1.,.5,uSelf*metalnessFactor),max(roughnessFactor,.75),uMatte); metalnessFactor*=1.-.8*uMatte;`);
    if (o.triplanar) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 { vec3 wn=inverseTransformDirection(normal,viewMatrix); vec3 b=pow(abs(wn),vec3(4.)); b/=b.x+b.y+b.z; float k=${o.triplanar.toFixed(3)}; vec4 sx=texture2D(tStone,vWp.zy*k),sy=texture2D(tStone,vWp.xz*k),sz=texture2D(tStone,vWp.xy*k); vec3 sd=(vec3(0.,sx.y-.5,sx.x-.5)*b.x+vec3(sy.x-.5,0.,sy.y-.5)*b.y+vec3(sz.x-.5,sz.y-.5,0.)*b.z); wn=normalize(wn+sd*1.7); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); float hh=sx.z*b.x+sy.z*b.y+sz.z*b.z; float mac=texture2D(tNoise,vWp.xz*.031+vWp.y*.023).r; float grime=smoothstep(2.6,0.,vWp.y+mac*1.5-.7); diffuseColor.rgb*=mix(.35,1.35,hh)*(.55+.9*mac)*(1.-.5*grime); roughnessFactor=mix(.95,.55,smoothstep(.35,.75,texture2D(tNoise,vWp.xz*.09+vWp.y*.05).g)*.8); }`);
    if (m.userData.fNormal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${m.userData.fNormal as string}`);
    if (m.userData.fMap) f = f.replace('#include <map_fragment>', `#include <map_fragment>\n${m.userData.fMap as string}`);
    if (m.userData.fRough) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${m.userData.fRough as string}`);
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 { vec3 wn=inverseTransformDirection(normal,viewMatrix); vec3 wv=normalize(cameraPosition-vWp); vec3 dd=vec3(0),ss=vec3(0); pyreLight(wn,wv,diffuseColor.rgb${o.fx ? '*(1.-.92*uSelf*metalnessFactor)' : ''},roughnessFactor,${(o.rt ?? .5).toFixed(2)},${(o.wrap ?? .15).toFixed(2)},dd,ss); reflectedLight.directDiffuse+=dd; reflectedLight.directSpecular+=ss;${o.fx ? SELF : ''}
  float fr=pow(1.-max(dot(wn,wv),0.),3.2); reflectedLight.directSpecular+=uRim*${(o.rim ?? 1).toFixed(2)}*fr*(.25+1.6*max(0.,dot(wn,uMoonDir)))*(.4+.6*clamp(wn.y+.5,0.,1.))${o.fx || o.ground ? '' : '*(1.-.85*smoothstep(.75,.97,wn.y))'}${o.ground ? '*(1.-smoothstep(30.,55.,length(vWp.xz)))' : ''}; ${o.fx ? 'reflectedLight.directSpecular*=mix(1.,.34,uMatte);' : ''} }`);
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.fx ? `{ float pal=vFx.w; float bn=texture2D(tNoise,vec2(vOp.x+vOp.z,vOp.y)*.8-vec2(0.,uT*.6)+vFx.z).g*.6+texture2D(tNoise,vec2(vOp.x-vOp.z,vOp.y)*2.3-vec2(0.,uT*.9)+vFx.z).b*.4; float fe=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),1.6); float hot=smoothstep(.50,.78,bn*.8+fe*.42); totalEmissiveRadiance+=fireRamp(.22+.50*hot,pal)*vFx.x*(.06+hot*.75); totalEmissiveRadiance+=fireRamp(.55+dEdge*.45,pal)*dEdge*1.4; }` : ''}\n${(m.userData.fEmis as string) ?? ''}`);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => JSON.stringify(o) + ((m.userData.key as string) ?? '');
  return m;
}
