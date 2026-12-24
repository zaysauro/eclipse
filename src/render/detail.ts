import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
/**
 * The game's surface library. Every fabric, hide, metal, stone and soil is synthesised once at start-up into a mip-mapped
 * texture array (normal.xy, height, variation), so close-ups show thread and grain and distance never shimmers.
 */
export const LAYERS = ['linen', 'twill', 'satin', 'leather', 'metal', 'mail', 'fur', 'wood', 'bark', 'stone', 'dirt', 'litter', 'turf', 'moss', 'strata', 'ash', 'skin', 'scale', 'ripple', 'knit'] as const;
export type Layer = typeof LAYERS[number];
export const L = Object.fromEntries(LAYERS.map((k, i) => [k, i])) as Record<Layer, number>;
export const uDet: { value: THREE.Texture | null } = { value: null };
const FS = /* glsl */`
precision highp float;varying vec2 vUv;uniform int uL;uniform float uN;
float H(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 H2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float N(vec2 p,vec2 r){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(H(mod(i,r)),H(mod(i+vec2(1,0),r)),f.x),mix(H(mod(i+vec2(0,1),r)),H(mod(i+vec2(1,1),r)),f.x),f.y);}
float F(vec2 u,vec2 r){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*N(u*r+float(i)*17.,r);r*=2.;a*=.5;}return s/.97;}
/* f1, f2-f1, id */
vec3 V(vec2 p,vec2 r,float j){vec2 i=floor(p),f=fract(p);float a=9.,b=9.,d;float id=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,r);vec2 o=g+.5+(H2(c)-.5)*j-f;d=dot(o,o);if(d<a){b=a;a=d;id=H(c+3.1);}else if(d<b)b=d;}return vec3(sqrt(a),sqrt(b)-sqrt(a),id);}
float ell(vec2 p,vec2 r){return length(p/r);}
/* x: height 0..1, y: variation */
vec2 S(vec2 u){float h=0.,v=.5;
 if(uL==0){vec2 q=u*40.+(vec2(N(u*vec2(6.,40.),vec2(6.,40.)),N(u*vec2(40.,6.)+9.,vec2(40.,6.)))-.5)*.35;vec2 i=floor(q),f=fract(q)-.5;float ov=mod(i.x+i.y,2.);float wa=sqrt(max(0.,1.-pow(f.x*2.1,2.))),we=sqrt(max(0.,1.-pow(f.y*2.1,2.)));float a=wa*(ov>.5?.62+.38*cos(f.y*3.14):.45),b=we*(ov>.5?.45:.62+.38*cos(f.x*3.14));h=max(a,b);v=a>b?H(vec2(mod(i.x,40.),1.)):H(vec2(mod(i.y,40.),7.));h*=.86+.14*N(u*160.,vec2(160.));}
 else if(uL==1){vec2 q=u*48.;float d=fract((q.x+q.y)/4.);float r=abs(d-.5)*2.;float th=sin((q.x-q.y)*3.14159);h=(1.-r*r)*.7+.18*th*(1.-r)+.25*F(u,vec2(24.));v=F(u+.3,vec2(12.));}
 else if(uL==2){float y=u.y*96.;float i=floor(y);float f=fract(y)-.5;h=.55+.3*sqrt(max(0.,1.-4.*f*f))*(.7+.6*H(vec2(mod(i,96.),floor(fract(u.x+H(vec2(mod(i,96.),4.)))*9.))));v=.5+.5*(H(vec2(mod(i,96.),2.))-.5);}
 else if(uL==3){vec2 w=u+.018*(vec2(F(u,vec2(6.)),F(u+.4,vec2(6.)))-.5);vec3 a=V(w*22.,vec2(22.),.95),b=V(w*46.,vec2(46.),.95);float cr=1.-smoothstep(.0,.10,abs(F(u+.7,vec2(5.,7.))-.5)*1.);h=smoothstep(0.,.22,a.y)*.5+smoothstep(0.,.30,b.y)*.28+.25*F(u,vec2(8.));h-=cr*.22;v=mix(a.z,F(u,vec2(5.)),.7);}
 else if(uL==4){vec3 a=V(u*9.,vec2(9.),.9);h=.6+.35*smoothstep(.0,.75,a.x)+.05*F(u,vec2(30.));float s=0.;for(int k=0;k<4;k++){float an=k==0?1.:k==1?-2.:k==2?3.:0.;vec2 q=vec2(u.x+u.y*an,u.y);float n=60.+float(k)*37.;float l=N(vec2(q.x*n,q.y*4.+float(k)*5.),vec2(n,4.));s=max(s,smoothstep(.93,.97,l)*step(.45,N(u*7.+float(k)*3.,vec2(7.))));}h-=s*.35;v=mix(F(u,vec2(6.)),0.,s*.8);}
 else if(uL==5){vec2 q=u*vec2(12.,12.);h=0.;for(int k=0;k<2;k++){vec2 p=q+vec2(float(k)*.5,float(k)*.5);vec2 i=floor(p),f=fract(p)-.5;float r=length(f);float t=1.-abs(r-.43)/.13;float tilt=(k==0?f.x:-f.x)*.55;float z=(t>0.?sqrt(t)*.5+.42+tilt*.6:0.);if(z>h){h=z;v=H(mod(i,12.)+float(k)*9.);}}}
 else if(uL==6){float s=0.,vv=0.;for(int k=0;k<3;k++){float n=26.+float(k)*21.;vec2 q=vec2(u.x*n+(F(u+float(k)*.2,vec2(4.))-.5)*n*.18,u.y);float i=floor(q.x);float o=H(vec2(mod(i,n),float(k)));float y=fract(q.y*(2.+float(k))+o);float f=abs(fract(q.x)-.5)*2.;float z=(1.-f*f)*(1.-y*y)*(.55+.2*float(k));if(z>s){s=z;vv=o;}}h=s;v=vv;}
 else if(uL==7){float g=F(u*vec2(1.,1.),vec2(10.,2.));float r=fract(g*7.);h=.5+.3*smoothstep(0.,.3,r)*smoothstep(1.,.55,r)+.25*(N(u*vec2(110.,5.),vec2(110.,5.))-.5);float k=smoothstep(.86,.95,N(u*vec2(70.,3.)+3.,vec2(70.,3.)));h-=k*.3;v=g;}
 else if(uL==8){vec2 w=u+vec2(.05*(F(u,vec2(4.))-.5),0.);vec3 a=V(w*vec2(9.,3.),vec2(9.,3.),1.),b=V(w*vec2(20.,8.),vec2(20.,8.),1.);h=smoothstep(0.,.42,a.y)*.62+smoothstep(0.,.3,b.y)*.22+.2*F(u,vec2(20.,8.));v=mix(a.z,F(u,vec2(7.)),.5);}
 else if(uL==9){float a=F(u,vec2(5.));vec3 p=V(u*14.,vec2(14.),1.);float pit=smoothstep(.30,.12,p.x)*step(.72,p.z);vec3 c=V((u+.02*F(u,vec2(9.)))*4.,vec2(4.),1.);h=.35+.5*a+.16*F(u+.2,vec2(26.))-pit*.4-smoothstep(.035,.0,c.y)*.28*step(.4,F(u+.6,vec2(3.)));v=a;}
 else if(uL==10){h=.30*F(u,vec2(8.))+.18*F(u,vec2(40.));v=F(u+.5,vec2(6.));for(int k=0;k<3;k++){float n=k==0?7.:k==1?15.:31.;vec3 c=V(u*n+float(k)*3.,vec2(n),.85);float sz=.18+.28*c.z;float z=1.-c.x/sz;if(z>0.&&c.z>.52){float hh=.38+.5*sqrt(z)*(k==0?1.:k==1?.6:.35);if(hh>h){h=hh;v=.5+.5*c.z;}}}}
 else if(uL==11){h=.22*F(u,vec2(12.));v=0.;for(int k=0;k<5;k++){float n=6.+float(k)*1.;vec2 q=u*n+float(k)*.37;vec2 i=floor(q);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y);vec2 cm=mod(c,n)+float(k)*31.;vec2 o=q-c-.5-(H2(cm)-.5)*.9;float a=H(cm+5.)*6.283;o=mat2(cos(a),-sin(a),sin(a),cos(a))*o;float t=o.x/.52;float w=.24*(1.-t*t)*(1.+.25*sin(o.x*30.));if(abs(t)<1.&&abs(o.y)<w){float e=1.-abs(o.y)/w;float z=.3+float(k)*.11+.16*e+.10*sin(o.x*22.+abs(o.y)*40.)*.3-smoothstep(.02,.0,abs(o.y))*.08;if(z>h){h=z;v=.15+.85*H(cm+9.);}}}}h=clamp(h,0.,1.);}
 else if(uL==12){h=.12*F(u,vec2(10.));v=.2;for(int k=0;k<6;k++){float n=11.+float(k)*2.;vec2 q=u*n+float(k)*.31;vec2 i=floor(q);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y);vec2 cm=mod(c,n)+float(k)*17.;vec2 o=q-c-.5-(H2(cm)-.5);float a=H(cm+2.)*6.283;o=mat2(cos(a),-sin(a),sin(a),cos(a))*o;float t=clamp(o.x/.95+.5,0.,1.);float cy=.22*(H(cm+7.)-.5)*t*t*4.;float w=.055*(1.-t);float d=abs(o.y-cy);if(abs(o.x)<.475&&d<w){float z=.22+.62*t*(1.-.25*t)+float(k)*.03+.1*(1.-d/w);if(z>h){h=z;v=H(cm+4.);}}}}}
 else if(uL==13){vec3 a=V(u*18.,vec2(18.),1.),b=V(u*40.,vec2(40.),1.);h=.55*(1.-a.x)+.3*(1.-b.x)+.2*F(u,vec2(8.));v=F(u,vec2(9.));}
 else if(uL==14){float w=F(u,vec2(3.,5.));float y=u.y*7.+floor(w*4.)*.0+(w-.5)*2.2;float s=fract(y);float led=smoothstep(0.,.12,s)*smoothstep(1.,.7,s);vec3 c=V((u+.02*w)*vec2(5.,8.),vec2(5.,8.),1.);h=led*.45+.3*F(u,vec2(9.))+.18*smoothstep(0.,.14,c.y);v=H(vec2(mod(floor(y),7.),3.))*.6+.4*w;}
 else if(uL==15){vec2 w=u+.03*(vec2(F(u,vec2(5.)),F(u+.3,vec2(5.)))-.5);vec3 c=V(w*7.,vec2(7.),1.);h=smoothstep(.0,.09,c.y)*.5+.3*F(u,vec2(14.))+.12*N(u*90.,vec2(90.));vec3 e=V(u*26.,vec2(26.),1.);h+=.3*smoothstep(.2,.05,e.x)*step(.8,e.z);v=mix(c.z,F(u,vec2(5.)),.5);}
 else if(uL==16){vec3 a=V(u*34.,vec2(34.),1.);h=.6*smoothstep(0.,.35,a.y)+.4*F(u,vec2(20.));v=F(u,vec2(6.));}
 else if(uL==17){vec2 q=u*vec2(12.,16.);h=0.;for(int k=0;k<2;k++){vec2 p=q+vec2(float(k)*.5,float(k)*.5);p.y=p.y;vec2 i=floor(p),f=fract(p)-vec2(.5,.35);float r=ell(f,vec2(.52,.62));if(r<1.){float z=.35+.55*(1.-r*r)*(.6-f.y*.6)+.05*float(k);if(z>h){h=z;v=H(mod(i,vec2(12.,16.))+float(k)*5.);}}}}
 else if(uL==18){h=0.;float a=.5;for(int k=0;k<4;k++){float n=3.*exp2(float(k));h+=a*(1.-abs(N(u*n+float(k)*5.,vec2(n))*2.-1.));a*=.55;}v=h;}
 else {vec2 q=u*vec2(16.,20.);vec2 i=floor(q);vec2 f=fract(q)-.5;float x=abs(f.x);float y=f.y+x*.9-.2;float z=1.-abs(fract(y+.5)-.5)*2.;h=smoothstep(.02,.45,z)*(1.-pow(abs(x-.24)*3.2,2.));v=H(vec2(mod(i.x,16.),3.));h*=.85+.15*N(u*120.,vec2(120.));}
 return vec2(clamp(h,0.,1.),v);}
void main(){float e=1./uN;vec2 c=S(vUv);float x=S(fract(vUv+vec2(e,0.))).x-S(fract(vUv-vec2(e,0.)+1.)).x,y=S(fract(vUv+vec2(0.,e))).x-S(fract(vUv-vec2(0.,e)+1.)).x;vec3 n=normalize(vec3(-x*uN*.011,-y*uN*.011,1.));gl_FragColor=vec4(n.xy*.5+.5,c);}`;
export function buildDetail(r: THREE.WebGLRenderer, size = 512) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, LAYERS.length, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false, anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy()) });
  const m = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: FS, uniforms: { uL: { value: 0 }, uN: { value: size } }, depthTest: false, depthWrite: false, toneMapped: false }), q = new FullScreenQuad(m), old = r.getRenderTarget();
  LAYERS.forEach((_, i) => { m.uniforms.uL.value = i; if (i === LAYERS.length - 1) rt.texture.generateMipmaps = true; r.setRenderTarget(rt, i); q.render(r); }); r.setRenderTarget(old); m.dispose(); q.dispose(); uDet.value?.dispose(); uDet.value = rt.texture; return rt;
}
/** GLSL: triplanar/planar lookups that add to `dN` (view-space normal push) and set `dH`, `dV`. */
export const DETAIL_GLSL = /* glsl */`
uniform sampler2DArray uDet;vec3 dN;float dH,dV;
void dPlane(vec3 n,vec2 uv,float l,float w,float s,vec3 px,vec3 py,vec2 dx,vec2 dy){vec4 t=textureGrad(uDet,vec3(uv,l),dx,dy);vec2 g=(t.xy*2.-1.)*s;vec3 a=cross(py,n),b=cross(n,px);vec3 T=a*dx.x+b*dy.x,B=a*dx.y+b*dy.y;float m=max(dot(T,T),dot(B,B));dN+=(T*g.x+B*g.y)*(m>0.?inversesqrt(m):0.)*w*(gl_FrontFacing?1.:-1.);dH+=t.z*w;dV+=t.w*w;}
void dTri(vec3 n,vec3 P,vec3 an,float l,float k,float s){vec3 w=pow(abs(an),vec3(6.));w/=w.x+w.y+w.z;P*=k;vec3 dx=dFdx(P),dy=dFdy(P),px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);dH=0.;dV=0.;
 if(w.x>.03)dPlane(n,P.zy,l,w.x,s,px,py,dx.zy,dy.zy);if(w.y>.03)dPlane(n,P.xz,l,w.y,s,px,py,dx.xz,dy.xz);if(w.z>.03)dPlane(n,P.xy,l,w.z,s,px,py,dx.xy,dy.xy);}
void dUV(vec3 n,vec2 uv,float l,float s){dH=0.;dV=0.;dPlane(n,uv,l,1.,s,dFdx(-vViewPosition),dFdy(-vViewPosition),dFdx(uv),dFdy(uv));}
`;
