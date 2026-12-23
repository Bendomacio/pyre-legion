/** All tree artwork is procedural: signed distances, noise and a blackbody ramp. Every pass outputs premultiplied colour
 *  for blendFunc(ONE, ONE_MINUS_SRC_ALPHA): alpha 0 = pure light, so fire adds to whatever shines through the canvas. */
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec4 uView;   // centre x, centre y, device px per tree unit, device pixel ratio
uniform vec2 uRes; uniform float uTime; uniform float uDim;  // uDim: 1 = normal, lower while a search is on
`;
const VERT = HEAD + `
vec2 toPx(vec2 w){ return (w-uView.xy)*uView.z + uRes*.5; }
vec4 clip(vec2 px){ vec2 c = px/uRes*2.-1.; return vec4(c.x,-c.y,0.,1.); }
vec2 corner(){ return vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.; }
`;
const FRAG = HEAD + `
out vec4 o;
float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vn(p)*.55+vn(p*2.1+7.3)*.3+vn(p*4.3+3.1)*.15; }
vec3 r5(vec3 a,vec3 b,vec3 c,vec3 d,vec3 e,float t){ t=clamp(t,0.,1.);
  vec3 x=mix(vec3(0),a,smoothstep(0.,.2,t)); x=mix(x,b,smoothstep(.2,.45,t)); x=mix(x,c,smoothstep(.45,.68,t)); x=mix(x,d,smoothstep(.68,.86,t)); return mix(x,e,smoothstep(.86,1.,t)); }
vec3 heat(float t,float cr){
  vec3 g=r5(vec3(.29,.059,.024),vec3(.647,.137,.039),vec3(1.,.353,.078),vec3(1.,.651,.239),vec3(1.,.945,.812),t);
  if(cr<.01) return g;
  return mix(g,r5(vec3(.20,.012,.045),vec3(.50,.03,.11),vec3(.898,.09,.247),vec3(1.,.29,.34),vec3(1.,.86,.82),t),cr); }
float dither(){ return (h1(gl_FragCoord.xy)-.5)/255.; }
`;

/** Emblem behind the ascendancy: forged rings, eight point sockets, a horned flame. */
export const EMBLEM = [VERT + `
out vec2 p; void main(){ p=corner()*1560.; gl_Position=clip(toPx(p)); }`, FRAG + `
in vec2 p; uniform float uPoints; uniform float uAsc[8]; uniform float uWake;
float ring(float r,float R,float w,float px){ return 1.-smoothstep(w,w+px,abs(r-R)); }
float flame(vec2 q){ // horned flame: a teardrop split by a rising tongue
  float y=q.y, x=abs(q.x);
  float body=length(vec2(x,y-.12))-.46;
  float horn=max(length(vec2(x-.06,y+.34))-.62, -(length(vec2(x+.16,y+.52))-.60));
  float tongue=max(length(vec2(x+.34,y+.12))-.52, y-.3);
  return min(max(body,-(length(vec2(x,y+.30))-.30)), min(max(horn,-y-1.02), tongue)); }
void main(){
  float px=1./uView.z*1.2, r=length(p), a=atan(p.y,p.x); vec3 c=vec3(0); float al=0.;
  float light=.55+.45*dot(p/max(r,1.),normalize(vec2(-.5,-.8)));
  float iron=ring(r,1405.,7.,px)+ring(r,1372.,2.2,px)*.7+ring(r,1120.,2.2,px)*.45+ring(r,560.,3.,px)*.7;
  float seg=abs(fract(a/6.2831853*96.)-.5); iron+=(1.-smoothstep(.06,.06+px*96./(6.28*1388.),seg))*step(1376.,r)*step(r,1398.)*.6;
  float ray=abs(fract(a/6.2831853*16.+.5)-.5)*6.2831853/16.*r; iron+=(1.-smoothstep(1.4,1.4+px,ray))*smoothstep(565.,575.,r)*smoothstep(700.,640.,r)*.6;
  iron=min(iron,1.);
  vec3 metal=mix(vec3(.20,.165,.148),vec3(.33,.34,.36),light*.45);
  c+=metal*iron*(.55+.45*light); al+=iron*.8;
  // the sigil is cold iron until the first point, then glows from within
  vec2 q=p/430.; float d=flame(q)*430.; float in_=1.-smoothstep(-px,px,d), edge=1.-smoothstep(4.,4.+px*1.5,abs(d));
  float n=fbm(vec2(q.x*3.,q.y*2.2+uTime*.35)); float t=uWake*(.22+.34*n+.22*smoothstep(-.9,.6,q.y));
  c+=in_*(heat(t,smoothstep(-.12,.12,q.x))*uWake+vec3(.07,.058,.052)*(1.-uWake)*(1.+light)); al+=in_*.75;
  c+=edge*mix(metal,heat(.72,smoothstep(-.12,.12,q.x)),uWake*.7)*.7; al+=edge*.5;
  c+=uWake*heat(.5,smoothstep(-.5,.5,q.x))*exp(-max(d,0.)/150.)*.11;
  // eight sockets along the lower arc: one per ascendancy point
  for(int i=0;i<8;i++){ if(float(i)>=uPoints) break; float an=radians(90.+(3.5-float(i))*14.); vec2 e=p-vec2(cos(an),sin(an))*1120.; float s=length(e);
    float cs=1.-smoothstep(34.,34.+px,s), rm=ring(s,34.,5.,px), f=uAsc[i];
    c=mix(c,vec3(.05,.04,.036),cs*.95); al=mix(al,.95,cs); c+=rm*metal*.9; al+=rm*.6;
    c+=f*(heat(.95-s/60.,0.)*(1.-smoothstep(16.,30.,s))+heat(.6,0.)*exp(-s/34.)*.55); }
  float fade=smoothstep(7.*uView.w,24.*uView.w,430.*uView.z); al=min(al,1.)*fade*uDim; o=vec4(c*fade*uDim+dither(),al); }`];

/** Dormant connections: thin iron, warmed by nearby fire. */
export const EDGES = [VERT + `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aT; // p0 p1 | n0 n1 | t0 t1 nodeA nodeB
uniform sampler2D uNodes; out float v; out float w; out vec2 warm; out float kindW;
vec4 node(float i){ int k=int(i); return texelFetch(uNodes,ivec2(k&127,k>>7),0); }
void main(){ vec2 c=corner()*.5+.5; w=max(3.2*uView.z,.55*uView.w); float half_=w+1.5; float side=c.y*2.-1.; v=side*half_;
  vec2 px=toPx(mix(aP.xy,aP.zw,c.x))+mix(aN.xy,aN.zw,c.x)*side*half_; vec4 a=node(aT.z),b=node(aT.w); warm=mix(a.xy,b.xy,mix(aT.x,aT.y,c.x)); gl_Position=clip(px); }`, FRAG + `
in float v; in float w; in vec2 warm; in float kindW;
void main(){ float d=abs(v), a=1.-smoothstep(w-.5,w+.5,d); float near=smoothstep(1.2,3.,w);
  float hi=mix(1.,.62+.5*smoothstep(w*.9,-w*.9,v),near);
  vec3 c=mix(vec3(.27,.262,.27),vec3(.205,.175,.16),near)*hi; float k=mix(.50,.95,near);
  float rim=mix(.55,smoothstep(.15,.95,abs(v)/w)*.75+.12,near); c+=heat(.22+.24*warm.x,warm.y)*warm.x*warm.x*rim*.62; a*=k*uDim; o=vec4(c*a,a); }`];

/** Dormant and allocated node bodies: cold stars far away, forged iron up close. */
export const NODES = [VERT + `
layout(location=0) in vec4 aP; // x y kind radius
uniform sampler2D uNodes; uniform sampler2D uFlags; out vec2 p; flat out float k; flat out float r; flat out vec4 st; flat out vec4 fl; flat out float seed;
void main(){ ivec2 t=ivec2(gl_InstanceID&127,gl_InstanceID>>7); st=texelFetch(uNodes,t,0); fl=texelFetch(uFlags,t,0); k=aP.z; seed=fract(float(gl_InstanceID)*.61803);
  r=max(aP.w*uView.z,(k==2.||k==3.||k==8.?1.25:.75)*uView.w); float q=r*(r<6.*uView.w?3.4:1.5)+2.; p=corner()*q; gl_Position=clip(toPx(aP.xy)+p); }`, FRAG + `
in vec2 p; flat in float k; flat in float r; flat in vec4 st; flat in vec4 fl; flat in float seed;
float sqr(vec2 q,float s){ q=abs(q)-s; return length(max(q,0.))+min(max(q.x,q.y),0.); }
vec2 rot(vec2 q){ return vec2(q.x-q.y,q.x+q.y)*.70710678; }
float shape(vec2 q){
  if(k==0.) return length(q)-.80;                                                     // rivet
  if(k==1.) return sqr(rot(q),.56)-.04;                                               // attribute stud
  if(k==2.) return min(sqr(q,.64),sqr(rot(q),.64))-.05;                               // notable: eight-point forged star
  if(k==3.){ vec2 a=abs(q); float s=(a.x+a.y-1.16)*.707; float cusp=.62-length(a-vec2(.98)); // keystone: four blades round a ring
    return min(max(s,cusp),length(q)-.70); }
  if(k==4.){ vec2 a=abs(q); return max(a.x*.866+a.y*.5,a.y)-.82; }                    // jewel socket: hexagon
  if(k==5.) return length(q)-.92;
  if(k==6.) return sqr(rot(q),.6);
  if(k==7.){ vec2 a=vec2(abs(q.x),q.y); return max(length(a-vec2(0.,.12))-.72,-(length(a-vec2(.62,-.86))-.52)); } // ascendancy rivet: cusped
  vec2 a=vec2(abs(q.x),q.y); float horn=max(length(a-vec2(.30,-.52))-.62,-(length(a-vec2(.06,-.80))-.60));       // ascendancy notable: horned ring
  return min(length(q-vec2(0.,.08))-.74,horn); }
void main(){ vec2 q=p/r; float dpr=uView.w, rl=r/dpr, lod=smoothstep(4.,8.5,rl); vec4 far=vec4(0),near=vec4(0);
  float lit=fl.x, cr=fl.y, dim=mix(1.,fl.w,1.-uDim), way=fl.z; bool big=k==2.||k==3.||k==8.;
  if(lod<1.){ float s=length(p)/r, core=1.-smoothstep(.62,1.05+.35/r,s); vec2 a=abs(p)/r;
    float tw=big?.75+.25*sin(uTime*(.6+seed)+seed*40.):1.;
    float spike=big?(exp(-a.x*5.)*exp(-a.y*1.1)+exp(-a.y*5.)*exp(-a.x*1.1))*(k==3.?.6:.34)*tw:0.;
    float b=k==0.||k==1.?.46:k==3.?.92:.62; vec3 c=mix(vec3(.45,.43,.43),vec3(.58,.62,.68),float(big))*b;
    c=mix(c,vec3(.62,.40,.26),way*.8*(1.-lit)); c+=heat(.30+.22*st.x,st.y)*st.x*.38;
    float al=core*mix(.62,.85,float(big)); far=vec4(c*(al+spike),al); }
  if(lod>0.){ float px=1./r, d=shape(q); float body=1.-smoothstep(-px,px,d);
    if(body>0.){ vec2 e=vec2(max(.012,px*.6),0.); vec2 g=vec2(shape(q+e.xy)-shape(q-e.xy),shape(q+e.yx)-shape(q-e.yx)); g/=max(length(g),1e-4);
      float w=k==5.?.10:.15, slope=smoothstep(-w,-w*.5,d)*1. - smoothstep(-w*2.6,-w*2.1,d)*smoothstep(-w*1.5,-w*2.,d)*1.; vec2 n=g*slope;
      float rec=1.-smoothstep(-w*2.5,-w*2.2,d); float ham=fbm(q*5.+seed*50.);
      vec3 m=vec3(.215,.182,.166)*(.72+.5*ham); if(big) m*=1.18; m=mix(m,vec3(.30,.205,.145)*(.8+.4*ham),way*.65);
      vec2 cold=normalize(vec2(-.5,-.85)); float lc=max(dot(n,cold),0.); vec2 wd=st.zw*2.-1.; float lw=max(dot(n,wd),0.);
      vec3 c=m*(.62+.25*(1.-slope*slope))+vec3(.373,.498,.612)*lc*.50+heat(.70,st.y)*(lw*1.1+.10)*st.x*(.6+.4*ham);
      c-=m*max(dot(n,-cold),0.)*.55;
      float dq=length(q); vec3 pit=vec3(.040,.033,.031)*(1.+.8*ham);
      if(k==4.) pit+=vec3(.08,.11,.14)*smoothstep(.5,.0,length(q+vec2(.12,.16)))*.8;         // empty jewel seat catches cold light
      else pit+=vec3(.20,.21,.23)*(1.-smoothstep(.10,.10+px*1.5,dq))*(big?1.4:.7);            // a dead spark
      if(k==3.) pit+=m*1.3*(1.-smoothstep(0.02,.02+px,abs(dq-.26)));
      float f=fbm(q*2.6+vec2(seed*30.,uTime*.45)), cs=cr==0.||cr==1.?cr:smoothstep(-.14,.14,q.x+(f-.5)*.5);
      float ck=1.-abs(2.*fbm(q*3.4+vec2(seed*17.,-uTime*.22))-1.); vec3 melt=heat(clamp(.43+.30*(1.-dq*1.6)+ck*ck*ck*ck*.34+(f-.5)*.30,0.,.965),cs);
      c=mix(c,mix(pit,melt,lit),rec); c+=lit*heat(.56,cs)*(1.-rec)*(.12+.40*smoothstep(-w*.2,-w*2.4,d))*(.6+.8*f);
      near=vec4(c*body,body); }
    float sh=(1.-body)*.55*(1.-smoothstep(0.,.30,d)); near.a+=sh*(1.-lit); }
  o=mix(far,near,lod)*dim; }`];

/** The path: an unlit fuse, then a burning thread with a white head and a cooling tail. */
export const THREAD = [VERT + `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aT; // p0 p1 | n0 n1 | t0 t1 step length
uniform sampler2D uSteps; out float v; out float t; out float hw; flat out vec4 s0; flat out vec4 s1; flat out float len; flat out float id;
void main(){ vec2 c=corner()*.5+.5; int k=int(aT.z); s0=texelFetch(uSteps,ivec2(k,0),0); s1=texelFetch(uSteps,ivec2(k,1),0); id=aT.z; len=aT.w;
  hw=clamp(34.*uView.z,7.*uView.w,46.*uView.w); float side=c.y*2.-1.; v=side*hw; t=mix(aT.x,aT.y,c.x);
  gl_Position=clip(toPx(mix(aP.xy,aP.zw,c.x))+mix(aN.xy,aN.zw,c.x)*side*hw); }`, FRAG + `
in float v; in float t; in float hw; flat in vec4 s0; flat in vec4 s1; flat in float len; flat in float id;
// s0: progress, heat, crimson parent, crimson child | s1: visible as fuse, 0, 0, 0
void main(){ float z=uView.z, dpr=uView.w, along=t*len, front=s0.x*len, d=abs(v); vec3 c=vec3(0); float al=0.;
  float w=max(4.2*z,.8*dpr), detail=smoothstep(.10,.35,z/dpr);
  // unlit fuse: twisted bronze cord
  float un=step(front,along)*s1.x; float tw=.65+.35*sin(along*.42+v/w*1.6)*detail; float cord=(1.-smoothstep(w-.5,w+.8,d))*un;
  c+=vec3(.52,.335,.22)*tw*cord*.85; al+=cord*.8;
  if(s0.x>0.){ float back=front-along; float run=step(.0001,s0.x)*(1.-step(.9999,s0.x));
    float on=smoothstep(-2./z,2./z,back)*1.; if(s0.x>=.9999) on=1.;
    float cr=mix(s0.z,s0.w,smoothstep(.15,.85,t));
    float n=fbm(vec2(along*.022-uTime*.9,id*3.7+v/hw*1.4)), n2=vn(vec2(along*.07-uTime*2.2,id)); float ax=along*z/dpr; // far out, the unevenness lives in screen space so the thread smoulders instead of looking like neon
    float sm=vn(vec2(ax*.09-uTime*.55,id*5.1))*.65+vn(vec2(ax*.31-uTime*1.3,id*2.3))*.35; n=mix(sm,n,detail); n2=mix(sm,n2,detail);
    float hot=max(run*exp(-max(back,0.)/170.),s0.y*.75);
    float sway=(n-.5)*w*2.4*detail; float dd=abs(v+sway);
    float core=1.-smoothstep(w*(.35+.5*n2),w*(1.1+.7*n2)+1.,dd);
    float glow=exp(-d/hw*4.6)*(1.-smoothstep(.75,1.,d/hw));
    float temp=mix(.40+.36*n,.50+.20*n,detail)+.42*hot; c+=on*(heat(temp+.14*core,cr)*core*(mix(.62+.6*n,.92,detail)+.3*hot)+heat(.42+.3*hot,cr)*glow*(.26+.42*n+.55*hot)); al+=on*core*.55;
    // the travelling head
    float hd=length(vec2((along-front)*z,v)); float R=max(16.*z,4.5*dpr); c+=run*(heat(1.02-hd/R*.36,cr*.6)*exp(-hd*hd/(R*R)*1.6)*1.5); }
  o=vec4(c*uDim,min(al,1.)*uDim); }`];

/** Fire on burning nodes (additive). */
export const FLAMES = [VERT + `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; // x y radius lit | heat crimson flashAge kind
out vec2 q; flat out float rp; flat out vec4 b; flat out float lit; flat out float seed;
void main(){ b=aB; lit=aA.w; seed=float(gl_InstanceID)*1.37; bool big=aB.w>.5; rp=max(aA.z*uView.z,(big?4.4:2.0)*uView.w); float e=big||aB.z<1.2?4.4:3.0;
  q=corner()*e; gl_Position=clip(toPx(aA.xy)+q*rp); }`, FRAG + `
in vec2 q; flat in float rp; flat in vec4 b; flat in float lit; flat in float seed;
void main(){ float big=b.w, ht=b.x, l=length(q), e=big>.5||b.z<1.2?4.4:3.0; float edge=1.-smoothstep(e*.6,e*.98,l); vec3 c=vec3(0);
  float detail=smoothstep(big>.5?2.5:5.,10.,rp/uView.w);
  float n=fbm(vec2(q.x*1.5+seed,q.y*1.05+uTime*1.5+seed)), cs=b.y==0.||b.y==1.?b.y:smoothstep(-.22,.22,q.x+(n-.5)*.7);
  float pulse=.9+.1*sin(uTime*2.1+seed);
  c+=heat(.44+.26*ht,cs)*exp(-l*(1.6-.45*ht-.25*big))*(.38+.32*big+.45*ht)*pulse;
  c+=(1.-detail)*heat(.88+.12*ht,cs)*exp(-l*l*(1.5+1.2*big))*(1.+.4*big);                          // far away: a bright star
  if(detail>0.){ float up=max(-q.y,0.), T=uTime*1.7+seed*3.;
    vec2 w=vec2(fbm(vec2(q.x*1.1+seed,q.y*.9+T))-.5,fbm(vec2(q.x*1.3-seed,q.y*.8+T*1.15))-.5); float grow=smoothstep(-.4,1.6,up);
    float x=q.x+w.x*(.25+1.5*grow); float tong=fbm(vec2(x*2.3+seed*2.,q.y*.75+T*1.25)); float top=1.02+(.55+1.75*tong*tong*2.2)*(big>.5?1.25:1.)*exp(-x*x*.95);
    float side=1.10-.30*up; float bodyX=smoothstep(side+.12,side-.38,abs(x)*(1.+up*.16)); float bodyY=smoothstep(top,top-.95,up)*smoothstep(1.34,.45,q.y+w.y*.5);
    float f=bodyX*bodyY*mix(1.,smoothstep(1.30,.84,l+w.x*.35)*.62,smoothstep(-.55,.35,q.y)); float open=smoothstep(.70,1.0,l);
    float tt=min(.80-.36*up/top+(tong-.45)*.5-smoothstep(.5,1.1,abs(x))*.16+.12*ht,.93); c+=detail*f*open*heat(tt,cs)*(.52+.34*big+.2*ht); }
  if(b.z<1.2){ float a=b.z/1.2, R=.8+3.3*(1.-pow(1.-a,3.)); c+=heat(1.-a*.55,cs)*exp(-pow((l-R)/(.10+.16*a),2.))*(1.-a)*(.5+.6*big); c+=heat(1.,cs)*exp(-l*l*.9)*pow(1.-a,4.)*.9; }
  o=vec4(c*edge*lit*uDim,0.); }`];

/** Sparks: position solved in the vertex shader from birth data. */
export const SPARKS = [VERT + `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; // x y birth life | vx vy size crimson
out vec2 q; flat out float a; flat out float cr;
void main(){ float age=(uTime-aA.z)/aA.w; if(age<0.||age>1.){ gl_Position=vec4(2.,2.,0.,1.); return; } float s=age*aA.w; a=age; cr=aB.w; q=corner();
  float drag=(1.-exp(-s*2.2))/2.2; float k=clamp(uView.z/uView.w,.16,.9)*uView.w;
  vec2 off=aB.xy*drag+vec2(sin(s*5.+aA.x)*9.*age,-46.*s*s*.5); vec2 px=toPx(aA.xy)+off*k; gl_Position=clip(px+q*max(aB.z*k,1.1*uView.w)*(1.-.55*age)); }`, FRAG + `
in vec2 q; flat in float a; flat in float cr; void main(){ float l=dot(q,q); o=vec4(heat(1.-a*.75,cr)*exp(-l*3.2)*(1.-smoothstep(.7,1.,l))*(1.-a*a)*uDim,0.); }`];

/** Thin rings in screen pixels: hover, keyboard focus, next point, search hits. */
export const RINGS = [VERT + `
layout(location=0) in vec4 aA; // x y radius(units) style: 0 hover, 1 next, 2 match
out vec2 p; flat out float R; flat out float s; void main(){ s=aA.w; float mn=(s==2.?3.6:s==1.?6.5:7.)*uView.w; R=max(aA.z*uView.z*1.22,mn); p=corner()*(R*1.7+4.*uView.w); gl_Position=clip(toPx(aA.xy)+p); }`, FRAG + `
in vec2 p; flat in float R; flat in float s; void main(){ float d=length(p), w=(s==2.?.75:.9)*uView.w; float r=1.-smoothstep(w,w+1.,abs(d-R)); vec3 c; float al;
  if(s==1.){ float b=.5+.5*sin(uTime*3.2); c=heat(.96,0.)*(r*(.7+.3*b)+exp(-abs(d-R)/(3.5*uView.w))*.30*(.4+.6*b)); al=r*.6; }
  else if(s==2.){ c=vec3(.925,.886,.812)*(r+exp(-abs(d-R)/(2.6*uView.w))*.22); al=r; }
  else { c=vec3(.925,.886,.812)*r; al=r; } o=vec4(c,al); }`];

/** Text sprites: red = letters, green = soot outline. */
export const TEXT = [VERT + `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC; // px rect | atlas rect (texels) | colour, alpha
out vec2 uv; flat out vec4 col; void main(){ vec2 c=corner()*.5+.5; uv=aB.xy+aB.zw*c; col=aC; gl_Position=clip(aA.xy+aA.zw*c); }`, FRAG + `
in vec2 uv; flat in vec4 col; uniform sampler2D uAtlas; void main(){ vec2 s=texture(uAtlas,uv/vec2(textureSize(uAtlas,0))).rg; float a=max(s.x,s.y*.82)*col.a; o=vec4((col.rgb*s.x+vec3(.071,.051,.047)*s.y*.82*(1.-s.x))*col.a,a); }`];
