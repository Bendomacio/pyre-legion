import * as T from 'three';
import { HASH, NOISE, RAMP } from '../../shaders/common';
import { SU } from './materials';
export const SKY = { uFire: { value: 0 }, uHole: { value: 0 }, uHoleDir: { value: new T.Vector3(0, .9, -.3).normalize() }, uStar: { value: 1 }, uCold: { value: 0 } };
export function makeSky() {
  const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: true, uniforms: { ...SKY, uMoonDir: SU.uMoonDir, uT: SU.uT, tNoise: SU.tNoise },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*300.,1.); gl_Position=p.xyww; }',
    fragmentShader: `${HASH}${NOISE}${RAMP}
varying vec3 vD; uniform sampler2D tNoise; uniform vec3 uMoonDir,uHoleDir; uniform float uT,uFire,uHole,uStar,uCold;
float cl(vec2 p){ vec2 w=vec2(texture2D(tNoise,p*.06+uT*.0012).r,texture2D(tNoise,p*.06+.4-uT*.001).g)-.5; vec2 q=p*.10+w*.32+vec2(uT*.0022,uT*.0009); return texture2D(tNoise,q).r*.56+texture2D(tNoise,q*2.3+w*.2).g*.28+texture2D(tNoise,q*5.1).b*.16; }
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(vec3(.016,.024,.036),vec3(.0030,.0046,.0090),smoothstep(0.,.7,y));
 float mu=dot(d,uMoonDir); vec3 mC=vec3(.62,.78,1.); 
 vec2 sp=d.xz/(y+.35)*52.; vec2 si=floor(sp); vec2 so=h22(si); float st=h21(si+9.); float s=smoothstep(.09,.0,length(fract(sp)-.2-.6*so))*step(.86,st)*(.6+.4*sin(uT*(1.+st*3.)+st*90.)); c+=s*pow((st-.86)/.14,3.)*1.3*uStar*vec3(.8,.9,1.);
 // moon
 vec3 mx=normalize(cross(uMoonDir,vec3(0,1,0))),my=cross(mx,uMoonDir); vec2 mp=vec2(dot(d,mx),dot(d,my))/.052; float md=length(mp); float cr=texture2D(tNoise,mp*.16+.3).r*.6+texture2D(tNoise,mp*.45).g*.4; float moon=smoothstep(1.,.965,md)*step(0.,mu); vec3 moonC=mC*mix(.55,1.55,smoothstep(.35,.62,cr))*(.75+.25*sqrt(max(0.,1.-md*md)))*2.1;
 // clouds, pushed aside where the comet comes through
 vec2 p=d.xz/(y+.16)*6.; float n=cl(p); vec3 hx=normalize(cross(uHoleDir,vec3(0,0,1))),hy=cross(hx,uHoleDir); vec2 hp=vec2(dot(d,hx),dot(d,hy)); float hr=length(hp)*step(0.,dot(d,uHoleDir))+step(dot(d,uHoleDir),0.)*9.; float ha=atan(hp.y,hp.x); float rr=.46*uHole*(1.+.35*(texture2D(tNoise,vec2(ha*.32,.2)).r-.5)*2.+.15*(n-.5)); float hole=uHole>.001?smoothstep(rr,rr*.55,hr):0.; float lip=uHole>.001?smoothstep(rr*1.75+.02,rr*1.02,hr)*(1.-hole):0.;
 float den=smoothstep(.40,.70,n+.05*uFire+lip*.12)*smoothstep(.0,.12,d.y)*(1.-hole); float n2=cl(p+uMoonDir.xz*.9); float lit=clamp((n-n2)*2.2+.45,0.,1.); 
 vec3 cc=vec3(.0055,.0075,.0115)+mC*(.034*lit+.50*pow(max(mu,0.),24.)*lit*(1.25-den)+.10*pow(max(mu,0.),5.)*lit); 
 float under=smoothstep(.45,.75,n)*(.35+.65*lit); cc+=(vec3(.115,.021,.0065)*(.35+under)+vec3(.42,.105,.018)*under*under*smoothstep(.5,1.5,uFire))*min(uFire,1.7)*mix(1.,.35,smoothstep(.1,.8,y))*smoothstep(-.02,.10,y);
 vec3 lc=mix(fireRamp(.50+.42*(n-.35),0.),fireRamp(.5+.4*(n-.3),3.),uCold); cc+=lc*lip*lip*uHole*1.5*(.35+n);
 float veil=mix(.985,.6,smoothstep(.55,.40,n)); c=c+moonC*moon*(1.-den*veil)+mC*.10*pow(max(mu,0.),90.)*(1.-den*.6); c=mix(c,cc,den);
 vec3 hc=mix(fireRamp(.62,0.),fireRamp(.75,3.),uCold); c+=hc*hole*uHole*pow(max(0.,1.-hr/max(rr,.01)),1.6)*1.6; float ray=texture2D(tNoise,vec2(ha*.9,uT*.02)).b; c+=hc*uHole*smoothstep(.95,.0,hr)*pow(ray,3.)*.55;
 c=mix(c,vec3(.010,.0135,.018)+fireRamp(.36,0.)*uFire*.10,smoothstep(.10,-.02,d.y)*.8); gl_FragColor=vec4(c,1.); }` });
  const mesh = new T.Mesh(new T.IcosahedronGeometry(1, 5), m); mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}
