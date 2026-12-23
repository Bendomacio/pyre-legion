import { DEPTH, HASH, RAMP } from './common';
export const SPRITE_V = /* glsl */`
attribute vec4 iA,iB,iC,iD,iE;
uniform vec3 uCam,uRight,uUp; uniform sampler2D tLight; uniform float uLS;
varying vec2 vUv; varying vec4 vC,vD,vE; varying float vZ; varying vec4 vRA,vRB; varying float vMix; varying vec3 vLit; varying float vH;
// cols, rows, frames, anchor
const vec4 S0=vec4(8,8,64,.02), S1=vec4(5,10,50,.02), S2=vec4(8,6,48,.19), S3=vec4(8,8,64,.1);
void main(){
 int sh=int(iC.x+.5); vec4 S= sh==0?S0: sh==1?S1: sh==2?S2: (sh==3||sh==5)?S3: vec4(1,1,1,.5); if(sh==5) S.w=.5; if(sh==6) S.w=0.;
 vec3 P=iA.xyz; vec2 c=position.xy; vec3 r,u; float al=length(iB.xyz);
 if(al>.01){ u=iB.xyz/al; r=cross(u,uCam-P); r=length(r)>1e-4?normalize(r):uRight; } else { float cs=cos(iD.w),sn=sin(iD.w); r=uRight*cs+uUp*sn; u=uUp*cs-uRight*sn; }
 float mir=fract(iD.z*7.31)>.5?1.:-1.; if(sh==4||sh==6) mir=1.;
 float cy=c.y+.5-S.w; vec3 w=P+r*c.x*mir*iA.w+u*cy*iB.w;
 vec4 mv=viewMatrix*vec4(w,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; vUv=c+.5; vC=iC; vD=iD; vE=iE; vH=w.y;
 float f=iC.y; float f0=floor(f); float f1=f0+1.; vMix=f-f0; if(sh==3||sh==5){ f0=min(f0,S.z-1.); f1=min(f1,S.z-1.); } else { f0=mod(f0,S.z); f1=mod(f1,S.z); }
 vRA=vec4(mod(f0,S.x),floor(f0/S.x),S.xy); vRB=vec4(mod(f1,S.x),floor(f1/S.x),S.xy);
 vLit=textureLod(tLight,P.xz/uLS+.5,2.).rgb*exp(-max(P.y,0.)*.16);
}`;
export const SPRITE_F = /* glsl */`
${DEPTH}${RAMP}
uniform sampler2D tFlame,tWall,tOrb,tBlastF,tBlastA,tBlastL,tNoise; uniform vec2 uRes; uniform float uTime; uniform vec3 uMoon; uniform vec4 uKeep; uniform float uKeepZ;
varying vec2 vUv; varying vec4 vC,vD,vE; varying float vZ; varying vec4 vRA,vRB; varying float vMix; varying vec3 vLit; varying float vH;
vec2 cell(vec2 uv,vec4 r){ uv=clamp(uv,vec2(.006),vec2(.994)); vec2 q=(r.xy+vec2(uv.x,1.-uv.y))/r.zw; return vec2(q.x,1.-q.y); }
float cap(vec2 p,vec2 a,vec2 b,float ra,float rb){ vec2 q=p-a,d=b-a; float h=clamp(dot(q,d)/dot(d,d),0.,1.); return length(q-d*h)-mix(ra,rb,h); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
// A Spirit of Solerai: cowl, shoulders, hanging sleeves and a robe that tears into tongues. q in metres, feet at 0.
vec4 soulFig(vec2 uv,float side,float back,float br,float sd,float heat){
 vec2 q=vec2((uv.x-.5)*1.7,uv.y*2.2); float t=uTime; vec3 n=texture2D(tNoise,vec2(q.x*.42+sd,q.y*.26-t*.34)).rgb-.5; vec3 m=texture2D(tNoise,vec2(q.x*1.15+sd*3.,q.y*.62-t*.86)).rgb-.5; vec3 h=texture2D(tNoise,vec2(q.x*2.7-sd,q.y*1.3-t*1.5)).rgb-.5;
 float low=1.-smoothstep(.15,1.0,q.y); vec2 w=q; w.x+=n.r*(.10+.30*low)+m.r*(.05+.10*low)+.05*sin(t*1.7+q.y*2.6+sd*9.)*low; w.y+=m.g*.07;
 float hw=mix(.30,.155,smoothstep(.0,.86,w.y)); hw=mix(hw,.255,smoothstep(.80,1.20,w.y)); hw*=1.-smoothstep(1.16,1.42,w.y)*.72; float d=max(abs(w.x)-hw,w.y-1.42);
 vec2 hc=vec2(side*.045,1.50); float cowl=length((w-hc)*vec2(1.,.80))-.165; cowl=smin(cowl,cap(w,hc+vec2(0,.08),hc+vec2(-side*.12-.02,.36),.10,.012),.08); d=smin(d,cowl,.10);
 for(int i=0;i<2;i++){ float s=i==0?-1.:1.; vec2 a=vec2(s*.20,1.22),b=vec2(s*(.33+.10*br),.92+.10*br); d=smin(d,cap(w,a,b,.075,.085),.06); d=smin(d,cap(w,b,b+vec2(s*.05,-.34),.10,.015),.05); }
 float lick=max(0.,m.b+h.r*.6+.06)*(.12+.20*low); float e=d-lick*.55; float body=smoothstep(.012,-.05,e); body*=smoothstep(.0,.62,uv.y*2.2-.02+(n.g+m.g)*.9);
 float in1=smoothstep(.0,-.17,d); float fold=.5+.5*sin(w.x*46.+n.b*16.+sd*5.); fold=mix(1.,.50+.62*fold,smoothstep(1.40,1.10,q.y)); float v=(.30+.58*in1)*fold+h.g*.26+m.r*.18; v*=mix(.52,1.,smoothstep(.05,1.15,q.y)); v+=.16*smoothstep(.05,-.04,abs(cowl)-.02)*step(1.25,q.y);
 v=clamp(v,0.,.93)*body; vec3 c=fireRamp(v,vC.z)*heat; float al=body*.90;
 float aura=exp(-max(e,0.)*9.)*(1.-body)*max(0.,.55+m.b*2.2)*smoothstep(0.,.5,uv.y)*smoothstep(1.,.84,uv.y); c+=fireRamp(.42*aura,vC.z)*heat*.8;
 if(back<.5){ vec2 fc=hc+vec2(side*.055,-.035); float fr=1.-.35*abs(side); float fd=length((w-fc)*vec2(1./fr,.74))-.098; float k=smoothstep(.022,-.03,fd); vec3 dark=vec3(.030,.0025,.002)+fireRamp(.30,vC.z)*.10*smoothstep(-.06,.0,fd); c=mix(c,dark,k); al=max(al,k*.97);
  for(int i=0;i<2;i++){ float s=i==0?-1.:1.; vec2 ep=(q-(fc+vec2(s*.036*fr+side*.012,.012)))*vec2(1.,1.9-s*0.); ep.y+=s*ep.x*.45; float g=exp(-dot(ep,ep)*7200.); c+=vec3(9.,5.2,1.7)*g*k; } c+=fireRamp(.8,vC.z)*br*exp(-dot(q-fc+vec2(0,.05),q-fc+vec2(0,.05))*420.)*2.; }
 return vec4(c,al); }
void main(){
 int sh=int(vC.x+.5); float sd=vD.z; vec2 uv=vUv;
 float sz=linZ(texture2D(tDepth,gl_FragCoord.xy/uRes).r); float soft=clamp((sz-vZ)/max(vE.w,.02),0.,1.)*clamp((vZ-.35)/.9,0.,1.);
 if(uKeep.w>0.){ float kd=length((gl_FragCoord.xy/uRes-uKeep.xy)*vec2(uRes.x/uRes.y,1.))/uKeep.z; soft*=1.-uKeep.w*smoothstep(1.,.5,kd)*smoothstep(uKeepZ+.9,uKeepZ+.1,vZ); }
 if(soft<=0.) discard;
 vec4 outc=vec4(0);
 if(sh==4){ // tiny soft light: head of a wisp or the heart of a flash. Never used as a stand-in for flame.
  vec2 q=(uv-.5)*2.; float d=length(q); float g=pow(max(0.,1.-d),2.4); vec3 c=fireRamp(clamp(g*1.25*vE.y,0.,1.),vC.z)*vD.x*g; outc=vec4(c,0.)*vC.w*soft; gl_FragColor=outc; return; }
 if(sh==6){ float bk=step(5.,vC.y); vec4 s=soulFig(uv,vC.y-bk*10.,bk,vD.y,sd,vD.x); gl_FragColor=s*vC.w*soft; return; }
 vec2 dx=dFdx(uv)/vRA.zw, dy=dFdy(uv)/vRA.zw;
 vec2 n=texture2D(tNoise,uv*vec2(.9,.6)+vec2(sd,sd*1.7-uTime*.35)).rg-.5; vec2 n2=texture2D(tNoise,uv*vec2(2.7,1.7)+vec2(sd*3.,-uTime*.8)).ba-.5;
 vec2 wuv=uv+(n*(sh==3?.13:.055)+n2*(sh==3?.05:.02))*vE.y*smoothstep(0.,.35,uv.y);
 vec2 a=cell(wuv,vRA), b=cell(wuv,vRB);
 float edge=smoothstep(0.,.07,uv.x)*smoothstep(1.,.93,uv.x)*smoothstep(1.,.86,uv.y); if(sh<=1) edge*=smoothstep(.0,.055+.05*n.x,uv.y-.012);
 float v;
 if(sh==0) v=mix(textureGrad(tFlame,a,dx,dy).r,textureGrad(tFlame,b,dx,dy).r,vMix);
 else if(sh==1) v=mix(textureGrad(tWall,a,dx,dy).r,textureGrad(tWall,b,dx,dy).r,vMix);
 else if(sh==2) v=mix(textureGrad(tOrb,a,dx,dy).r,textureGrad(tOrb,b,dx,dy).r,vMix);
 else v=mix(textureGrad(tBlastF,a,dx,dy).r,textureGrad(tBlastF,b,dx,dy).r,vMix);
 // erosion: thin parts die first, so flames tear and detach instead of fading like a decal
 float er=vD.y+ (n2.x+n.y)*.22*step(.001,vD.y); v=clamp((v-er)/max(1.-er,.05),0.,1.)*edge;
 if(sh==5) v*=0.;
 if(sh==3){ float br=n2.x*.9+n.y*.7; v*=clamp(1.+br*1.3,.25,1.25); } if(sh==2&&vE.y>2.){ vec2 q=uv*vec2(3.2,2.0)+vec2(sd*5.,-uTime*1.9); float hf=texture2D(tNoise,q+n*.25).r*.55+texture2D(tNoise,q*2.7+n2*.3).g*.45; float rip=smoothstep(.36,.62,hf); v*=mix(1.,.28+1.0*rip,smoothstep(.02,.22,uv.y)*.95); v=clamp(v-(1.-rip)*.10,0.,1.); } float bright=v*vE.z; vec3 c=fireRamp(bright,vC.z)*vD.x; float body=1.-exp(-v*v*3.2); if(sh==3) body*=.6;
 vec3 col=c*vC.w*soft; float al=body*vC.w*soft*.85;
 if(sh==3||sh==5){ vec2 a2=a,b2=b; float A=mix(textureGrad(tBlastA,a2,dx,dy).r,textureGrad(tBlastA,b2,dx,dy).r,vMix); float L=mix(textureGrad(tBlastL,a2,dx,dy).r,textureGrad(tBlastL,b2,dx,dy).r,vMix);
  A=clamp((A-vD.y*.7)/(1.-vD.y*.7),0.,1.)*edge*smoothstep(0.,.05,uv.y); A*=vE.x*soft*vC.w; L=pow(L,1.6);
  vec3 alb=vC.z>2.5&&vC.z<3.5?vec3(.55,.62,.68):vec3(.075,.066,.062); float under=mix(1.25,.35,clamp(uv.y*1.3,0.,1.));
  vec3 lt=vLit/(1.+dot(vLit,vec3(.33))*.35); vec3 s=alb*(uMoon*(.15+L*1.6)+lt*(under*.8+L*.5)*.8); col=col+s*A*(1.-al); al=al+A*(1.-al); }
 gl_FragColor=vec4(col,al);
}`;
/** Sparks: 256 per block, position solved analytically (drag + gravity + curl), drawn as true motion streaks. */
export const SPARK_V = /* glsl */`
${HASH}
uniform sampler2D tEmit,tBlock; uniform vec3 uCam; uniform vec2 uRes; uniform float uTime,uShutter; varying vec4 vS; varying vec2 vQ; varying float vZ;
vec3 cn(vec3 p,float t){ vec3 q=p*1.1; vec3 a=vec3(sin(q.y*1.7+t*1.3)+cos(q.z*1.3-t),sin(q.z*1.9+t*.9)+cos(q.x*1.5+t*1.1),sin(q.x*1.6-t*.7)+cos(q.y*1.4+t)); q=p*2.9+a; return a+.5*vec3(sin(q.y+t*2.1),sin(q.z-t*1.7),sin(q.x+t*1.9)); }
vec3 at(float a,vec3 o,vec3 v,float g,float k,float cu,float sd){ float e=(1.-exp(-k*a))/k; vec3 p=o+v*e; p.y-=g*(a-e)/k; p+=cn(o*.6+vec3(sd*.13)+v*.05,a*1.4)*cu*a*(.35+.65*min(a,1.)); 
 if(p.y<.02) p.y=.02+(.02-p.y)*.16*exp(-a); return p; }
void main(){
 int id=gl_InstanceID; vec2 bk=texelFetch(tBlock,ivec2(id/256,0),0).rg; int row=int(bk.x+.5); float li=float(id%256)+bk.y*256.;
 vec4 e0=texelFetch(tEmit,ivec2(0,row),0),e1=texelFetch(tEmit,ivec2(1,row),0),e2=texelFetch(tEmit,ivec2(2,row),0),e3=texelFetch(tEmit,ivec2(3,row),0),e4=texelFetch(tEmit,ivec2(4,row),0),e5=texelFetch(tEmit,ivec2(5,row),0);
 vec4 h=h41(li*1.37+e5.w*91.7),h2=h41(li*2.11+e5.w*37.3+5.);
 float life=e2.y*(.35+.65*h.y*h.y+.15*h.x), a; bool dead=false; int mode=int(e4.w+.5);
 if(mode==0){ a=e0.w-h2.w*e5.x; dead=a<0.||a>life; }
 else if(mode==1){ float t=e0.w+h.x*life; a=mod(t,life); float born=e0.w-a; dead=born<0.||(e5.x>0.&&born>e5.x); float k=floor(t/life); h=fract(h+k*vec4(.618,.381,.273,.719)); h2=fract(h2+k*vec4(.271,.577,.849,.113)); }
 else a=0.;
 vec3 o,p,p2; float v,w=e3.x*(.45+1.1*h.w*h.w);
 if(mode==2){ // ash that fills a box around the camera
  vec3 B=e4.xyz; vec3 q=(h.xyz)*B+vec3(uTime*.35*(h2.x-.2),-uTime*e2.x*(.5+h2.y),uTime*.2*(h2.z-.5)); q+=vec3(sin(uTime*.7+h.x*40.),0.,cos(uTime*.6+h.y*40.))*.35; vec3 c=uCam-B*.5; p=c+mod(q-c,B); p2=p+vec3(0.,.012,0.); v=e3.z<3.5?.55+.3*sin(uTime*3.+h.z*50.):.5+.5*h2.w; dead=p.y<0.; if(e3.z<3.5&&h2.y>.5) dead=true;
 } else {
  vec3 seg=e4.xyz; o=e0.xyz+seg*(h.z-.5)+ (h2.xyz-.5)*e5.y;
  float ph=h.x*6.2831+li, ct=mix(1.,1.-2.*h2.y,e1.w); float st=sqrt(max(0.,1.-ct*ct)); vec3 d=e1.xyz; vec3 t1=normalize(abs(d.y)<.9?cross(d,vec3(0,1,0)):cross(d,vec3(1,0,0))),t2=cross(d,t1);
  vec3 dir=d*ct+(t1*cos(ph)+t2*sin(ph))*st; vec3 vel=dir*e2.x*(.25+.9*h2.x*h2.x+.2*h2.z);
  p=at(a,o,vel,e2.z,max(e2.w,.05),e3.w,li); p2=at(max(0.,a-uShutter*e5.z),o,vel,e2.z,max(e2.w,.05),e3.w,li);
  float k=a/life; v=mix(1.,.36,pow(k,.7))*(.8+.2*sin(a*31.+li)); w*=1.-k*k; 
 }
 vec4 c0=projectionMatrix*viewMatrix*vec4(p,1.),c1=projectionMatrix*viewMatrix*vec4(p2,1.); if(dead||c0.w<.12||c1.w<.12){ gl_Position=vec4(2,2,2,1); return; }
 vec2 s0=c0.xy/c0.w*uRes*.5,s1=c1.xy/c1.w*uRes*.5; vec2 dl=s0-s1; float L=length(dl); vec2 ax=L>.01?dl/L:vec2(0,1); vec2 nr=vec2(-ax.y,ax.x);
 float px=w*projectionMatrix[1][1]*uRes.y*.5/c0.w; float mn=1.1; float al=min(1.,px/mn); px=max(px,mn); L=min(L,uRes.y*.12);
 vec2 q=position.xy; vec2 off=ax*(q.y*(L+px*2.)-L*.5)+nr*q.x*px*2.; gl_Position=vec4(c0.xy+off/(uRes*.5)*c0.w,c0.zw); vQ=q*2.; vS=vec4(v,al,e3.z,e3.y*exp(-c0.w*.012)); vZ=c0.w; }`;
export const SPARK_F = /* glsl */`
${DEPTH}${RAMP}
uniform vec2 uRes; varying vec4 vS; varying vec2 vQ; varying float vZ;
void main(){ float sz=linZ(texture2D(tDepth,gl_FragCoord.xy/uRes).r); if(sz<vZ) discard; float g=max(0.,1.-length(vQ)); g=smoothstep(0.,.55,g)*(.55+.45*g);
 if(vS.z>3.5&&vS.z<4.5){ float a=g*vS.y*vS.w*.55; gl_FragColor=vec4(fireRamp(vS.x,4.)*.22*a,a*.6); return; }
 gl_FragColor=vec4(fireRamp(vS.x,vS.z)*g*vS.y*vS.w,0.); }`;
/** The player's ring once more, on top of the fire, so she is found at a glance even inside her own wall. */
export const RING_V = /* glsl */`uniform vec4 uRing; varying vec2 vP; varying float vZ; void main(){ vec3 p=position*1.12; float c=cos(uRing.w),s=sin(uRing.w); vec4 mv=viewMatrix*vec4(uRing.x+p.x*2.*c+p.y*2.*s,.05,uRing.z-p.x*2.*s+p.y*2.*c,1.); vZ=-mv.z; vP=position.xy*2.; gl_Position=projectionMatrix*mv; }`;
export const RING_F = /* glsl */`
${DEPTH} uniform vec2 uRes; varying vec2 vP; varying float vZ;
void main(){ if(linZ(texture2D(tDepth,gl_FragCoord.xy/uRes).r)<vZ-.25) discard; float r=length(vP); float af=abs(atan(vP.y,vP.x)-1.5708); float g=smoothstep(.075,.0,abs(r-.86))+smoothstep(.03,.0,abs(r-.70))*.5+step(af,.30)*step(.86,r)*step(af/.30,(1.-r)/.13); g=min(g,1.); gl_FragColor=vec4(vec3(2.3,1.05,.26)*g,g*.9); }`;
export const DISTORT_V = /* glsl */`
attribute vec4 iA,iB; uniform vec3 uRight,uUp; varying vec2 vUv; varying vec4 vB; varying float vZ;
void main(){ vec3 r=uRight,u=uUp; if(iB.w>.5){ u=normalize(vec3(uUp.x*.3,1.,uUp.z*.3)); } vec3 w=iA.xyz+r*position.x*iA.w+u*position.y*iB.x; vec4 mv=viewMatrix*vec4(w,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; vUv=position.xy*2.; vB=iB; }`;
export const DISTORT_F = /* glsl */`
${DEPTH}
uniform sampler2D tNoise; uniform vec2 uRes; uniform float uTime; varying vec2 vUv; varying vec4 vB; varying float vZ;
void main(){ float sz=linZ(texture2D(tDepth,gl_FragCoord.xy/uRes).r); float s=clamp((sz-vZ+1.)*1.,0.,1.)/(1.+vZ*.06); float d=length(vUv);
 if(vB.w<.5){ float r=smoothstep(1.,.86,d)*smoothstep(.62,.86,d); gl_FragColor=vec4(vUv/max(d,.01)*r*vB.y*s,0.,0.); return; }
 vec2 n=texture2D(tNoise,vUv*vec2(.35,.22)+vec2(vB.z,-uTime*.55+vB.z*3.)).rg+texture2D(tNoise,vUv*vec2(.9,.6)+vec2(-vB.z,-uTime*1.2)).ba-1.; float m=smoothstep(1.,.3,d); gl_FragColor=vec4(n*m*vB.y*s,0.,0.); }`;
/** Top-down maps that every surface samples: unlimited cheap lights, and scorch / heat / crater / frost. */
export const TOP_V = /* glsl */`
attribute vec4 iA,iB,iC; uniform float uLS; varying vec2 vUv; varying vec4 vB,vC; varying vec2 vW;
void main(){ float c=cos(iC.w),s=sin(iC.w); vec2 q=position.xy*2.*iA.zw; q=vec2(q.x*c-q.y*s,q.x*s+q.y*c); vW=iA.xy+q; gl_Position=vec4(vW/uLS*2.,0.,1.); vUv=position.xy*2.; vB=iB; vC=iC; }`;
export const LIGHT_F = /* glsl */`
varying vec2 vUv; varying vec4 vB,vC; void main(){ float d2=dot(vUv,vUv); if(d2>1.) discard; float w=1.-d2; w*=w; float f=w/(1.+(d2+vC.x)*vC.y); gl_FragColor=vec4(vB.rgb*f,1.); }`;
export const DECAL_F = /* glsl */`
uniform sampler2D tNoise; varying vec2 vUv; varying vec4 vB,vC; varying vec2 vW;
void main(){ float ty=vC.x; float n=texture2D(tNoise,vW*.11+vC.y).r, n2=texture2D(tNoise,vW*.37+vC.y).g; float d;
 if(ty<.5) d=length(vUv)+(n-.5)*.55+(n2-.5)*.28;                                      // scorch
 else if(ty<1.5) { vec2 q=vUv; d=max(abs(q.y),smoothstep(.8,1.,abs(q.x)))+(n-.5)*.7+(n2-.5)*.3; }  // burning line
 else if(ty<2.5) { float a=atan(vUv.y,vUv.x); float ray=texture2D(tNoise,vec2(a*.95,vC.y)).b; d=length(vUv)*(1.25-.55*ray)+(n2-.5)*.2; } // crater with rays
 else { float r=length(vUv); float g=smoothstep(.72,.94,r)*smoothstep(1.,.94,r); gl_FragColor=vB*g; return; }  // running ring
 float m=smoothstep(1.,.35,d); gl_FragColor=vB*vec4(m,m*m,m,m); }`;
