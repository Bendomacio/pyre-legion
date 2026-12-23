import * as T from 'three';
import { bake } from '../core/tex';
import { enhance, LS } from './materials';
/** The ritual floor. Height, joints, carved sigil channels, cracks and a fine vein field are baked once; the shader lights the veins and channels with heat. */
const H = /* glsl */`
uniform sampler2D tN;
float ln(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
void main(){ vec2 p=(vUv-.5)*${LS.toFixed(1)}; vec2 wv=vec2(texture2D(tN,p*.13).r,texture2D(tN,p*.13+.37).g)-.5; vec2 wf=vec2(texture2D(tN,p*.9).r,texture2D(tN,p*.9+.37).g)-.5; vec2 q=p+wv*.22+wf*.045; float r=length(q),a=atan(q.y,q.x);
 float R[11]; R[0]=0.;R[1]=1.5;R[2]=3.2;R[3]=5.1;R[4]=7.2;R[5]=9.4;R[6]=11.7;R[7]=14.1;R[8]=17.0;R[9]=20.2;R[10]=23.4;
 float jd=9.,id=0.; for(int i=0;i<10;i++){ if(r>=R[i]&&r<R[i+1]){ float rm=(R[i]+R[i+1])*.5; float N=i==0?1.:floor(6.2831*rm/(1.7+.5*h11(float(i)*3.1))); float ta=(a/6.2831+.5)*N+h11(float(i)+.5)*3.; float sid=mod(floor(ta),N); float jt=(h21(vec2(sid,float(i)))-.5)*.0; float fa=fract(ta+jt); jd=min(min(r-R[i],R[i+1]-r),i==0?9.:min(fa,1.-fa)/N*6.2831*r); id=h21(vec2(sid+.5,float(i)+7.)); } }
 float outer=smoothstep(21.5,26.,r+(wv.x)*7.); vec3 vo=voro(q*.55); jd=mix(jd,vo.x*1.4,step(.5,outer)); id=mix(id,vo.y,step(.5,outer));
 float n1=texture2D(tN,p*.05).r,n2=texture2D(tN,p*.35).g,n3=texture2D(tN,p*1.4).b,n4=texture2D(tN,p*5.).a;
 float chip=smoothstep(.0,.16+.16*n2,jd+ (n3-.5)*.12);                      // worn joints
 vec3 c1=voro(q*.62+wv*1.4+3.),c2=voro(q*2.1+wf*.9+9.),c3=voro(q*5.3+wf*2.); float cm=smoothstep(.50,.62,texture2D(tN,p*.045+.2).b);
 float crack=smoothstep(.030,.004,c1.x)*cm+smoothstep(.035,.004,c2.x)*smoothstep(.55,.68,texture2D(tN,p*.08+.6).a)*.75;
 // carved sigil: rings and a seven-pointed star, the channels lava runs in
 float sg=9.; sg=min(sg,abs(length(p)-9.4)); sg=min(sg,abs(length(p)-12.9)); sg=min(sg,abs(length(p)-3.2)); for(int i=0;i<7;i++){ float t0=float(i)*.8976+.4488,t1=t0+.8976*3.; sg=min(sg,ln(p,vec2(cos(t0),sin(t0))*9.4,vec2(cos(t1),sin(t1))*9.4)); }
 float ang=atan(p.y,p.x)*28./6.2831; float gi=floor(ang); float gf=fract(ang)-.5; vec2 gl=vec2(gf*2.5,length(p)-11.15); float hh=h11(gi+31.); float g1=abs(gl.x)+step(.7,abs(gl.y)); float g2=length(vec2(gl.x-(hh-.5)*.5,abs(gl.y)-.35-hh*.2))-.2; float rune=min(g1,abs(g2)); rune=min(rune,abs(gl.x*(hh>.5?1.:-1.)+gl.y*.8)+step(.55,abs(gl.y))); sg=min(sg,rune+.02);
 float chan=smoothstep(.115+.05*(n3-.5),.045,sg+(n2-.5)*.05)*(1.-outer);
 float h=.55+(id-.5)*.16+(n1-.5)*.25+(n2-.5)*.13+(n3-.5)*.10+(n4-.5)*.05; h=mix(h-.38,h,chip); h-=crack*.30; h=mix(h,.10+n3*.06,chan); h=mix(h,h*.6+(n2-.3)*.55+(c2.z<.35?.12:0.),outer);
 float vein=max(smoothstep(.10,.0,c1.x)*.95,max(smoothstep(.085,.0,c2.x)*.8,smoothstep(.09,.0,c3.x)*.5)); 
 gl_FragColor=vec4(h,chan,vein,clamp(id*.6+n1*.4,0.,1.)); }`;
const N = /* glsl */`uniform sampler2D tH; uniform float uE; void main(){ float k=30.; float a=texture2D(tH,vUv+vec2(uE,0)).r-texture2D(tH,vUv-vec2(uE,0)).r,b=texture2D(tH,vUv+vec2(0,uE)).r-texture2D(tH,vUv-vec2(0,uE)).r; float c=texture2D(tH,vUv).r; float ao=0.; for(int i=0;i<12;i++){ float t=float(i)*2.399; ao+=max(0.,texture2D(tH,vUv+vec2(cos(t),sin(t))*uE*(2.+float(i)*1.3)).r-c); } gl_FragColor=vec4(.5-vec2(a,b)*k*.12,exp(-ao*.75),c); }`;
export function makeGround(r: T.WebGLRenderer, size: number, noise: T.Texture) {
  const hT = bake(r, size, H, { half: true, wrap: false, uniforms: { tN: { value: noise } } });
  const nT = bake(r, size, N, { wrap: false, uniforms: { tH: { value: hT.texture }, uE: { value: 1 / size } } }); const h8 = bake(r, size, 'uniform sampler2D tH; void main(){ gl_FragColor=texture2D(tH,vUv); }', { wrap: false, uniforms: { tH: { value: hT.texture } } }); hT.dispose(); h8.texture.anisotropy = 16; nT.texture.anisotropy = 16;
  const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.userData = { key: 'ground', u: { tH: { value: h8.texture }, tNm: { value: nT.texture } },
    fPars: 'uniform sampler2D tH,tNm; vec4 gH,gN,gM; float gIn,gWet,gHeat; vec3 gEm;',
    fMap: /* glsl */`
 vec2 gu=vWp.xz/uLS+.5; gIn=smoothstep(39.,33.,length(vWp.xz)); gH=texture2D(tH,gu); gN=texture2D(tNm,gu); gM=texture2D(tMarks,gu); if(gIn<=0.) gM=vec4(0.);
 float o1=texture2D(tNoise,vWp.xz*.021).r,o2=texture2D(tNoise,vWp.xz*.13).g,o3=texture2D(tNoise,vWp.xz*.9).b,o4=texture2D(tNoise,vWp.xz*3.7).a; 
 float tone=mix(.5+o2*.5-.3,gH.a,gIn); vec3 stone=mix(vec3(.052,.049,.050),vec3(.115,.105,.098),tone)*(.62+.75*o3)*(.75+.5*o4); stone=mix(stone,vec3(.075,.06,.047)*(.6+o3),smoothstep(.45,.7,o1)*.5);
 float hgt=mix(o2*.6+o3*.3,gH.r,gIn); gWet=smoothstep(.50,.40,hgt+ (o1-.5)*.9)*smoothstep(.40,.52,o2*.5+o1*.5+.02); gWet=max(gWet,.35*smoothstep(.45,.6,o1)); gWet*=1.-smoothstep(36.,58.,length(vWp.xz));
 gHeat=gM.g; float ch=clamp(gM.r,0.,1.); gWet*=(1.-ch)*(1.-clamp(gHeat*2.,0.,1.)); stone*=mix(1.,.5,gWet); stone=mix(stone,vec3(.012,.0105,.010)*(.7+o3),ch*(.72+.28*o2)); stone*=mix(1.,.30,gH.g*gIn);
 float fz=clamp(gM.a*(.55+.9*o2)-.12,0.,1.); stone=mix(stone,vec3(.42,.50,.56)*(.6+.6*o3),fz*.8); diffuseColor.rgb=stone*mix(1.,.12,smoothstep(38.,95.,length(vWp.xz)));
 float vn=gH.b*gIn; float cr=gM.b; float ed=smoothstep(1.02-cr*.95,1.12-cr*.55,vn+ (o3-.5)*.12)*step(.01,cr); float hv=clamp(cr*1.15,0.,1.); float seam=gH.g*gIn; float flow=texture2D(tNoise,vWp.xz*.16+vec2(uT*.010,-uT*.007)).r*.6+texture2D(tNoise,vWp.xz*.55-uT*.02).g*.4;
 float sv=uSeam*smoothstep(.62-.34*uSeam,.80-.25*uSeam,flow); gEm=fireRamp(clamp(.24+.62*hv*(.75+.5*o3),0.,1.),0.)*ed*(.5+1.1*hv);
 gEm+=fireRamp(clamp((.30+.42*flow)*(.45+.75*sv),0.,.86),0.)*seam*sv*1.1; float coal=smoothstep(.45,.75,o3*.6+o4*.5); gEm+=fireRamp(clamp(gHeat*(.30+.5*coal),0.,.82),0.)*gHeat*(.10+coal*.9)*.8;`,
    fRough: 'roughnessFactor=mix(mix(.86,.62,o3),.13,gWet); roughnessFactor=mix(roughnessFactor,.97,clamp(gM.r,0.,1.)*.8); roughnessFactor=mix(roughnessFactor,.35,fz);',
    fNormal: /* glsl */`{ vec2 e=mix(vec2(texture2D(tStone,vWp.xz*.23).xy-.5)*1.5,(gN.xy-.5)*2.6,gIn); e+=(texture2D(tStone,vWp.xz*.9).xy-.5)*.9; e*=1.-gWet*.93; vec3 wn=normalize(vec3(e.x,1.,e.y)); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); float ao=mix(1.,gN.z,gIn*.85); diffuseColor.rgb*=ao; }`,
    fEmis: /* glsl */`totalEmissiveRadiance+=gEm; { vec3 wv=normalize(cameraPosition-vWp); vec3 wn=inverseTransformDirection(normal,viewMatrix); float f=.03+.97*pow(1.-max(wv.y,0.),5.); vec2 su=gl_FragCoord.xy/uVP+wn.xz*vec2(.05,.10); float bl=mix(4.2,.3,gWet); vec3 rf=textureLod(tRefl,su,bl).rgb*.6+textureLod(tRefl,su+vec2(0.,.02*(1.+bl)),bl+1.).rgb*.4; totalEmissiveRadiance+=min(rf,vec3(12.))*f*mix(.30,2.6,gWet)*(1.-clamp(gM.r,0.,1.)*.8); }` };
  enhance(m, { rt: 1, wrap: 0, rim: .5, ground: true });
  const g = new T.PlaneGeometry(420, 420, 1, 1); g.rotateX(-Math.PI / 2); const mesh = new T.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { mesh, dispose: () => { h8.dispose(); nT.dispose(); g.dispose(); m.dispose(); } };
}
