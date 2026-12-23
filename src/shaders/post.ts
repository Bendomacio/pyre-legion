import { DEPTH, HASH } from './common';
const VP = /* glsl */`uniform mat4 uInvP,uInvV; vec3 vpos(vec2 uv,float d){ vec4 q=uInvP*vec4(uv*2.-1.,d*2.-1.,1.); return q.xyz/q.w; }`;
export const AO_F = /* glsl */`
${DEPTH}${VP} varying vec2 vUv; uniform vec2 uRes; uniform float uProjY;
void main(){ float d=textureLod(tDepth,vUv,0.).r; if(d>=.99999){ gl_FragColor=vec4(1); return; } vec3 p=vpos(vUv,d); vec2 e=1./uRes;
 vec3 l=p-vpos(vUv-vec2(e.x,0.),textureLod(tDepth,vUv-vec2(e.x,0.),0.).r), r=vpos(vUv+vec2(e.x,0.),textureLod(tDepth,vUv+vec2(e.x,0.),0.).r)-p, b=p-vpos(vUv-vec2(0.,e.y),textureLod(tDepth,vUv-vec2(0.,e.y),0.).r), t=vpos(vUv+vec2(0.,e.y),textureLod(tDepth,vUv+vec2(0.,e.y),0.).r)-p;
 vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
 float R=.9, sr=min(R*uProjY*.5/-p.z,.18), a0=6.2831*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))), s=0.; 
 for(int i=0;i<12;i++){ float f=(float(i)+.5)/12.; float a=a0+f*6.2831*3.; vec2 o=vec2(cos(a),sin(a))*sr*f*vec2(uRes.y/uRes.x,1.); vec3 q=vpos(vUv+o,textureLod(tDepth,vUv+o,0.).r)-p; float dd=dot(q,q); s+=max(0.,dot(n,q)-.03)/(dd+.02)*smoothstep(R*R,0.,dd); }
 gl_FragColor=vec4(vec3(pow(clamp(1.-s*.30,0.,1.),1.5)),1.); }`;
/** Height fog lit by the same top-down light map: fire genuinely glows through the mist, instead of a screen-wide bloom haze. */
export const FOG_F = /* glsl */`
${DEPTH}${VP} varying vec2 vUv; uniform sampler2D tLight,tNoise; uniform float uLS,uTime,uFog,uSteps,uFrame; uniform vec3 uCam,uMoonDir,uMoonC,uFogC,uSkyFire;
void main(){ float d=textureLod(tDepth,vUv,0.).r; vec3 vp=vpos(vUv,d); vec3 w=(uInvV*vec4(vp,1.)).xyz; vec3 rd=w-uCam; float L=min(length(rd),d>.99999?160.:220.); rd=normalize(rd);
 float top=9.; float t0=0.,t1=L; if(uCam.y>top){ if(rd.y>=0.){ gl_FragColor=vec4(0,0,0,1); return; } t0=(top-uCam.y)/rd.y; } else if(rd.y>0.) t1=min(t1,(top-uCam.y)/rd.y);
 float jit=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))+uFrame*.618); vec3 acc=vec3(0); float T=1.; float n=uSteps; t1=max(t1,t0); float near=min(t1-t0,60.);
 float mu=max(0.,dot(rd,uMoonDir)); vec3 amb=uFogC+uMoonC*(.10+.9*pow(mu,12.));
 for(float i=0.;i<n;i++){ float f=(i+jit)/n; float t=t0+near*f*f; float dt=near*2.*f/n; vec3 p=uCam+rd*t; vec2 q=p.xz*.045+vec2(uTime*.011,uTime*.006); float nz=textureLod(tNoise,q,0.).r*.65+textureLod(tNoise,q*2.7+p.y*.05-uTime*.009,0.).g*.5;
  float den=uFog*(exp(-p.y*.55)*smoothstep(.25,.85,nz)*1.9+.10*exp(-p.y*.18)); vec3 lit=textureLod(tLight,p.xz/uLS+.5,1.5).rgb*exp(-max(p.y,0.)*.28)*.20; lit/=1.+.35*max(lit.r,lit.g); float a=1.-exp(-den*dt); acc+=T*a*(amb+lit); T*=1.-a; }
 if(t1-t0>60.){ float rest=t1-t0-60.; float a=1.-exp(-uFog*.055*rest); acc+=T*a*(amb*1.15+uSkyFire*.35); T*=1.-a; }
 gl_FragColor=vec4(acc,T); }`;
export const COMPOSITE_F = /* glsl */`
${DEPTH} varying vec2 vUv; uniform sampler2D tScene,tFx,tAO,tFog,tDist; uniform float uAO,uDist; uniform vec2 uHalf,uRes; uniform vec4 uCoC; // focus, aperture, max, on
vec4 fogAt(vec2 uv,float z){ vec4 s=vec4(0); float w=0.; for(int i=0;i<4;i++){ vec2 o=(vec2(i&1,i>>1)-.5)*uHalf*1.5; float zz=linZ(textureLod(tDepth,uv+o,0.).r); float k=1./(.05+abs(zz-z)/z); s+=textureLod(tFog,uv+o,0.)*k; w+=k; } return s/w; }
vec3 full(vec2 uv){ float z=linZ(texture2D(tDepth,uv).r); vec3 c=texture2D(tScene,uv).rgb; if(uAO>0.){ float ao=0.; for(int i=0;i<4;i++) ao+=textureLod(tAO,uv+(vec2(i&1,i>>1)*2.-1.)*2./uRes,0.).r*.25; float lum=dot(c,vec3(.3,.6,.1)); c*=mix(1.,ao,uAO*(1.-smoothstep(.5,2.,lum))); }
 vec4 f=fogAt(uv,z); c=c*f.a+f.rgb; return min(c,vec3(60.)); }
void main(){ vec2 o=uDist>0.?texture2D(tDist,vUv).rg*.035:vec2(0); vec2 uv=clamp(vUv+o,.001,.999); vec3 c=full(uv);
 if(uCoC.w>0.){ float z=linZ(texture2D(tDepth,uv).r); float r=min(abs(z-uCoC.x)/z*uCoC.y,uCoC.z); if(r>.6){ vec3 s=c; float w=1.; for(int i=0;i<40;i++){ float a=float(i)*2.39996,q=sqrt((float(i)+.5)/40.)*r; vec2 p=uv+vec2(cos(a),sin(a))*q/uRes; float zz=linZ(textureLod(tDepth,p,0.).r); float rr=min(abs(zz-uCoC.x)/zz*uCoC.y,uCoC.z); float k=smoothstep(q-1.,q+1.,rr); vec4 f=textureLod(tFog,p,0.); s+=min(textureLod(tScene,p,0.).rgb*f.a+f.rgb,vec3(20.))*k; w+=k; } c=s/w; } }
 vec4 fx=texture2D(tFx,uv); gl_FragColor=vec4(c*(1.-clamp(fx.a,0.,1.))+fx.rgb,1.); }`;
export const DOWN_F = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 o){ vec3 c=texture2D(tSrc,vUv+o*uPx).rgb; if(uFirst>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.9,4.,l); c/=1.+max(c.r,max(c.g,c.b))*.10; } return c; }
void main(){ vec3 a=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); vec3 b=s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)); vec3 c=s(vec2(0,-2))+s(vec2(0,2))+s(vec2(-2,0))+s(vec2(2,0)); gl_FragColor=vec4(a*.125+b*.03125+c*.0625+s(vec2(0))*.125,1.); }`;
export const UP_F = /* glsl */`
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uK; void main(){ vec3 c=vec3(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.; c+=texture2D(tSrc,vUv+vec2(x,y)*uPx).rgb*w; } gl_FragColor=vec4(c*uK,1.); }`;
export const FINAL_F = /* glsl */`
${HASH} varying vec2 vUv; uniform sampler2D tSrc,tBloom; uniform float uBloom,uExp,uTime,uGrain,uVig,uWhite,uFade,uBars,uCA,uSat,uAspect; uniform vec3 uTint;
vec3 aces(vec3 c){ const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=A*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c,0.,1.); }
void main(){ vec2 q=vUv-.5; vec3 c; if(uCA>0.){ vec2 o=q*dot(q,q)*uCA; c=vec3(texture2D(tSrc,vUv+o).r,texture2D(tSrc,vUv).g,texture2D(tSrc,vUv-o).b); } else c=texture2D(tSrc,vUv).rgb;
 c+=texture2D(tBloom,vUv).rgb*uBloom; c*=uExp*uTint; float v=dot(q*vec2(min(uAspect/1.6,1.25),1.),q*vec2(min(uAspect/1.6,1.25),1.)); c*=mix(1.,smoothstep(.75,.12,v),uVig);
 c=mix(c,vec3(2.7,1.30,.50),uWhite); c=aces(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0),mix(vec3(l),c,uSat)); c+=vec3(-.004,.000,.007)*(1.-smoothstep(0.,.25,l));
 c=max(c,vec3(0)); c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); float g=h21(gl_FragCoord.xy+fract(uTime*7.13)*917.)-.5; c+=g*uGrain*(1.-.6*l); c*=uFade; if(uBars>0.) c*=smoothstep(.5-uBars,.5-uBars-.0012,abs(q.y)); gl_FragColor=vec4(c,1.); }`;
