import * as T from 'three';
import type { Frame } from '../core/frame';
import { enhance, SU } from './materials';
import { rockGeo } from './ruins';
import { NOISE, RAMP, HASH } from '../../shaders/common';
/** Debris, ice shards and the comet's body, plus flat ground marks (telegraphs, cast rings). */
export class Props {
  group = new T.Group(); private rocks: T.InstancedMesh; private ht = new T.InstancedBufferAttribute(new Float32Array(512 * 4), 4); private marks: T.InstancedMesh; private hid: T.InstancedMesh; private mk = new T.InstancedBufferAttribute(new Float32Array(192 * 4), 4); private o = new T.Object3D();
  constructor() {
    const g = rockGeo(9); this.ht.setUsage(T.DynamicDrawUsage); g.setAttribute('iHt', this.ht); const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .85 });
    m.userData = { key: 'rock', vPars: 'attribute vec4 iHt; varying vec4 vHt; varying vec3 vRp;', fPars: `varying vec4 vHt; varying vec3 vRp; float rv,rn; ${NOISE}`, fMap: `vec3 q=vRp*1.35; vec4 t1=texture2D(tNoise,q.xy*.33+q.z*.21),t2=texture2D(tNoise,q.zy*.71+q.x*.17); rn=t1.g; vec3 an=abs(normalize(vRp)); vec2 fu=an.x>an.y&&an.x>an.z?vRp.zy:an.y>an.z?vRp.xz:vRp.xy; fu+=(vec2(t1.r,t2.b)-.5)*.55; vec3 v1=voro(fu*1.5+4.),v2=voro(fu*3.9+9.); rv=clamp(smoothstep(.10,.0,v1.x)+smoothstep(.07,.0,v2.x)*.45*smoothstep(.45,.6,t2.a),0.,1.); vec3 rk=vec3(.055,.048,.045)*(.6+.9*rn); vec3 ic=mix(vec3(.10,.16,.22),vec3(.50,.62,.70),smoothstep(.35,.75,t2.a)); diffuseColor.rgb=mix(rk,ic*(vHt.x>.01?.32:1.),vHt.y);`, fRough: 'roughnessFactor=mix(.9,.18,vHt.y);',
      fEmis: 'float hk=vHt.x; totalEmissiveRadiance+=fireRamp(clamp(.30+.66*rv*min(hk,1.2),0.,1.),vHt.z>.5&&vHt.z<1.5?1.:0.)*rv*hk*(vHt.y>.01?2.4:.7)+fireRamp(.36+.12*rn,vHt.z>.5&&vHt.z<1.5?1.:0.)*smoothstep(.5,1.,hk)*(1.-vHt.y)*.35; if(vHt.y>.5&&hk<=.01) totalEmissiveRadiance+=vec3(.035,.075,.11)*(.4+rv);' };
    enhance(m, { rt: .5, wrap: .1, rim: 2 }); const b = m.onBeforeCompile.bind(m); m.onBeforeCompile = (s, r) => { b(s, r); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vHt=iHt; vRp=position;'); };
    this.rocks = new T.InstancedMesh(g, m, 512); this.rocks.frustumCulled = false; this.rocks.castShadow = true; this.rocks.count = 0; this.rocks.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const q = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.mk.setUsage(T.DynamicDrawUsage); q.setAttribute('iMk', this.mk);
    const mm = new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: T.AdditiveBlending, uniforms: { tNoise: SU.tNoise, uT: SU.uT }, vertexShader: 'attribute vec4 iMk; varying vec4 vM; varying vec2 vP; void main(){ vM=iMk; vP=position.xz; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: `${HASH}${NOISE}${RAMP} uniform sampler2D tNoise; uniform float uT; varying vec4 vM; varying vec2 vP; void main(){ float r=length(vP),a=atan(vP.y,vP.x); float n=texture2D(tNoise,vP*.6+uT*.03).r; float g=0.; int ty=int(vM.x+.5);
 if(ty==0){ float ring=smoothstep(.035,.0,abs(r-.965)); float fill=smoothstep(vM.z,vM.z-.05,r)*step(r,.97)*(.10+.22*smoothstep(.35,.7,n)); float edge=smoothstep(.05,.0,abs(r-vM.z))*step(r,.97)*.8; float tick=smoothstep(.10,.0,abs(r-.90))*step(.5,fract(a*24./6.2831))*.35; g=ring+fill+edge+tick*step(r,.95); }
 else if(ty==1){ vec2 q=abs(vP); float e=max(smoothstep(.10,.0,1.-q.y),smoothstep(.02,.0,1.-q.x)); float fill=step(vP.x*.5+.5,vM.z)*(.12+.22*smoothstep(.35,.7,n)); g=e+fill; }
 else if(ty==3){ g=smoothstep(.07,.0,abs(r-.86))*1.5+smoothstep(.025,.0,abs(r-.70))*.7+smoothstep(.95,.2,r)*.16; float af=abs(a-1.5708); g+=step(af,.30)*smoothstep(.0,.03,.998-r)*step(.86,r)*1.6*step(af/.30,(1.-r)/.13); }
 else if(ty==4){ g=smoothstep(.13,.0,abs(r-.82))*(.55+.45*step(.0,sin(a*3.+1.57)))+smoothstep(.95,.1,r)*.12; }
 else { g=smoothstep(.06,.0,abs(r-.95))+smoothstep(.02,.0,abs(r-.80))*.6+smoothstep(.09,.0,abs(r-.875))*step(.45,h21(vec2(floor(a*30./6.2831),floor((r-.80)*60.))))*.7; g*=.6+.8*n; }
 if(g*vM.y<.004) discard; gl_FragColor=vec4(fireRamp(ty==2?.72:.70,vM.w)*g*vM.y*.75,1.); }` });
    this.marks = new T.InstancedMesh(q, mm, 192); this.marks.frustumCulled = false; this.marks.count = 0; this.marks.renderOrder = 2; this.marks.instanceMatrix.setUsage(T.DynamicDrawUsage); this.group.add(this.rocks, this.marks);
    // warnings stay readable where a body stands on them: the hidden part shows through, faintly
    const mh = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthFunc: T.GreaterDepth, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: T.AdditiveBlending, uniforms: mm.uniforms, vertexShader: mm.vertexShader, fragmentShader: mm.fragmentShader.replace('float r=length(vP)', 'if(vM.x>1.5||vM.w<4.5||vM.w>5.5) discard; float r=length(vP)').replace('*vM.y*.75', '*vM.y*.34').replace('(.10+.22*', '0.*(.10+.22*').replace('(.12+.22*', '0.*(.12+.22*') }); this.hid = new T.InstancedMesh(q, mh, 192); this.hid.instanceMatrix = this.marks.instanceMatrix; this.hid.frustumCulled = false; this.hid.renderOrder = 3; this.hid.visible = false; this.group.add(this.hid);
  }
  draw(f: Frame) {
    const o = this.o; f.rocks.forEach((r, i) => { o.position.set(...r.p); o.rotation.set(r.rx, r.ry, r.rz); o.scale.set(...r.s); o.updateMatrix(); this.rocks.setMatrixAt(i, o.matrix); this.ht.setXYZW(i, r.heat, r.ice, r.pal, 0); }); this.rocks.count = f.rocks.length; this.rocks.visible = f.rocks.length > 0; this.rocks.instanceMatrix.needsUpdate = true; this.ht.needsUpdate = true;
    f.marks.forEach((m, i) => { o.position.set(m.x, .03 + i * .0008 + (m.y ?? 0), m.z); o.rotation.set(0, m.rot, 0); o.scale.set(m.rx, 1, m.rz); o.updateMatrix(); this.marks.setMatrixAt(i, o.matrix); this.mk.setXYZW(i, m.type, m.a, m.b, m.pal); }); this.marks.count = f.marks.length; this.marks.visible = f.marks.length > 0; this.hid.count = f.marks.length; this.hid.visible = f.low && this.marks.visible; this.marks.instanceMatrix.needsUpdate = true; this.mk.needsUpdate = true;
  }
}
