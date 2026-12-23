/** Shared GLSL. Everything is a function of time and seed, never of the previous frame, so the film can be scrubbed. */
export const HASH = /* glsl */`
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec4 h41(float p){ vec4 q=fract(vec4(p)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
`;
export const NOISE = /* glsl */`
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float a=.5,s=0.; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<5;i++){ s+=a*vnoise(p); p=m*p+3.1; a*=.5; } return s; }
vec3 voro(vec2 p){ vec2 n=floor(p),f=fract(p); vec2 mg,mr; float md=8.; float id=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j); vec2 o=h22(n+g); vec2 r=g+o-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;id=h21(n+g+7.);} }
 md=8.; for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j); vec2 o=h22(n+g); vec2 r=g+o-f; if(dot(mr-r,mr-r)>.00001) md=min(md,dot(.5*(mr+r),normalize(r-mr))); }
 return vec3(md,id,length(mr)); }
`;
/** Black-body style ramps in linear HDR. pal: 0 spell, 1 legion, 2 infusion gold, 3 ice, 4 ash, 5 cold telegraph white */
export const RAMP = /* glsl */`
vec3 ramp5(float v, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e){
 v=clamp(v,0.,1.); vec3 r=mix(vec3(0),a,smoothstep(0.,.2,v)); r=mix(r,b,smoothstep(.16,.42,v)); r=mix(r,c,smoothstep(.36,.62,v)); r=mix(r,d,smoothstep(.58,.8,v)); return mix(r,e,smoothstep(.78,1.,v)); }
vec3 fireRamp(float v,float pal){
 if(pal<.5) return ramp5(v,vec3(.035,.0032,.0012),vec3(.40,.022,.004),vec3(1.9,.27,.022),vec3(4.6,1.45,.16),vec3(9.,5.6,2.1));
 if(pal<1.5) return ramp5(v,vec3(.03,.0006,.0025),vec3(.30,.003,.015),vec3(1.5,.018,.070),vec3(3.6,.16,.22),vec3(6.8,2.7,2.3));
 if(pal<2.5) return ramp5(v,vec3(.03,.014,.002),vec3(.32,.115,.010),vec3(1.8,.70,.075),vec3(4.6,2.25,.38),vec3(8.4,6.1,2.7));
 if(pal<3.5) return ramp5(v,vec3(.004,.010,.016),vec3(.05,.13,.20),vec3(.32,.72,1.0),vec3(1.1,1.9,2.3),vec3(3.2,4.,4.4));
 if(pal<4.5) return vec3(.16,.15,.145)*v;
 if(pal>6.5) return ramp5(v,vec3(.030,.0012,.004),vec3(.42,.012,.022),vec3(1.9,.20,.11),vec3(4.0,1.55,.60),vec3(7.6,5.6,3.4));
 if(pal>5.5) return ramp5(v,vec3(.016,.0012,.020),vec3(.20,.006,.16),vec3(1.05,.035,.62),vec3(2.9,.30,1.7),vec3(5.4,2.2,4.6));
 return ramp5(v,vec3(.02,.025,.03),vec3(.16,.2,.24),vec3(.7,.85,.95),vec3(1.8,2.,2.2),vec3(4.,4.2,4.4));
}
`;
export const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uNF;
float linZ(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
`;
export const FSV = /* glsl */`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
