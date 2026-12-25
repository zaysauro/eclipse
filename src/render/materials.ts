import * as THREE from 'three';
import { DETAIL_GLSL, L as LAY, uDet, type Layer } from './detail';
/** Shared uniforms: every surface in the game reads the same light/fog/time state, which keeps the palette coherent. */
export const G = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(-.35, .42, -.84).normalize() }, uSunCol: { value: new THREE.Color(1.0, .78, .5) },
  uFogA: { value: new THREE.Color('#8fa3ad') }, uFogB: { value: new THREE.Color('#f2b679') }, uFogDens: { value: .0075 }, uFogHeight: { value: .055 }, uFogBase: { value: -6 },
  uWind: { value: new THREE.Vector2(.8, .35) }, uPlayer: { value: new THREE.Vector3() }, uWorldPulse: { value: 0 },
};
export const NOISE = /* glsl */`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
float fbm2(vec3 p){return (vn(p)*.62+vn(p*2.1+3.)*.38);}
/* distance to voronoi cell border - used for the gold seams */
vec2 voro(vec3 x){vec3 n=floor(x),f=fract(x);float d1=8.,d2=8.;for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec3 g=vec3(i,j,k),r=g+h33(n+g)-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}return vec2(sqrt(d1),sqrt(d2)-sqrt(d1));}
`;
/* aerial perspective + height fog, tinted toward the corona */
(THREE.ShaderChunk as any).fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vFogW;
#endif`;
(THREE.ShaderChunk as any).fog_vertex = `#ifdef USE_FOG
vFogW=(inverse(viewMatrix)*mvPosition).xyz;
#endif`;
export const FOG_FN = `uniform vec3 uFogA,uFogB,uSunDir,uSunCol;uniform float uFogDens,uFogHeight,uFogBase,uTime;
vec3 applyFog(vec3 col,vec3 w){vec3 d=w-cameraPosition;float L=length(d);vec3 v=d/max(L,1e-3);
 float a=uFogHeight,y0=cameraPosition.y-uFogBase,k=a*v.y;float hf=exp(-a*max(y0,-40.))*(abs(k)<1e-4?L:(1.-exp(-min(k*L,60.)*1.))/k);
 float f=1.-exp(-uFogDens*(L*.35+hf*2.2));f=clamp(f,0.,.97);
 float s=max(dot(v,uSunDir),0.);vec3 fc=mix(uFogA,uFogB,pow(s,3.)*.85+.12)+uSunCol*pow(s,24.)*.18;return mix(col,fc,f);}`;
(THREE.ShaderChunk as any).fog_pars_fragment = `${FOG_FN}
#ifdef USE_FOG
varying vec3 vFogW;
#endif`;
(THREE.ShaderChunk as any).fog_fragment = `#ifdef USE_FOG
gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vFogW);
#endif`;
export function bindGlobals(sh: any) { for (const k of Object.keys(G)) sh.uniforms[k] = (G as any)[k]; }
/* stock three.js materials get the same atmosphere */
(THREE.Material.prototype as any).onBeforeCompile = function (sh: any) { bindGlobals(sh); };

const BUMP = `vec3 bump(vec3 n,float h,float k){vec3 p=-vViewPosition,sx=dFdx(p),sy=dFdy(p);vec3 r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1);det*=(float(gl_FrontFacing)*2.-1.);
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-k*g);}`;
export interface SurfOpts { shell?: number; fur?: number; fd?: number; kind: string; color: string; trim?: string; rough?: number; metal?: number; pattern?: string; trimw?: number; wear?: number; crack?: number; map?: THREE.Texture; glow?: number; side?: THREE.Side; irisColor?: string; tint2?: string; scale?: number; local?: boolean; moss?: number; layer?: Layer; k?: number; ks?: number; fuzz?: number; motif?: number; engrave?: number; vcol?: boolean }
const BODY: Record<string, string> = {
  cloth: `float e=vTrim;vec3 an=normalize(vNl);dTri(normal,P,an,uLay,uK,uKs);float big=fbm2(P*4.6);
   #ifdef PAT_BROCADE
   {vec2 c=vUv2*uMot;c.x+=mod(floor(c.y),2.)*.5;vec2 f=fract(c)-.5;f.x=abs(f.x);float a=atan(f.x,f.y),r=length(f);float aa=max(fwidth(c.x),fwidth(c.y));
    float og=abs(f.x*1.15+.29*cos(f.y*6.2832)-.29)-.018;float bud=r-(.15+.055*cos(a*6.)+.02*cos(a*12.));float bl=length((f-vec2(.17,.13))*vec2(1.,1.9))-.075;float bl2=length((f-vec2(.15,-.17))*vec2(1.6,1.))-.07;float vein=abs(bud+.045)-.008;
    float m=max(max(smoothstep(aa,-aa,og),smoothstep(aa,-aa,bud)*(1.-smoothstep(aa,-aa,vein)*.8)),max(smoothstep(aa,-aa,bl),smoothstep(aa,-aa,bl2)));m=mix(m,.32,smoothstep(.03,.12,aa));
    col=mix(col*.94,col*1.16+uTrim*.018,m);ro=mix(ro,ro-.20,m);hgt+=m*.18;dN*=1.-.45*m;}
   #endif
   col*=.80+.40*big;col*=.66+.52*dH;col*=.92+.16*dV;ro+=.06*big;
   float ed=e+(vn(P*60.)-.5)*.0035*uWear;
   if(uTrimW>0.){float a=uTrimW*.35,b=uTrimW*1.25,w=.0007+fwidth(ed);float tr=smoothstep(a-w,a,ed)*smoothstep(b,b-w,ed);float fine=smoothstep(b+.0035-w,b+.0045,ed)*smoothstep(b+.0085+w,b+.0075,ed);float mid=(ed-a)/(b-a);float cord=.5+.5*cos(mid*12.566);tr=max(tr,fine);tr*=mix(1.,smoothstep(.35,.6,vn(P*14.)),uWear*.8);
    float tw=.5+.5*sin((P.x+P.z)*900.+P.y*900.+mid*6.);tw=mix(tw,.5,smoothstep(.12,.42,fwidth(P.x+P.z+P.y)*143.));cord=mix(cord,.5,smoothstep(.2,.6,fwidth(mid)*2.));col=mix(col,uTrim*(.55+.35*cord+.25*tw),tr);me=mix(me,.8,tr);ro=mix(ro,.36+.12*tw,tr);hgt+=tr*(1.6+cord*.8);col*=1.-.45*smoothstep(a+w*2.,a-w,ed)*step(a*.3,ed);}
   if(uWear>0.){float dirt=smoothstep(.45,.0,vOP.y)*.55+fbm2(P*9.)*.25;col=mix(col,vec3(.10,.08,.06),dirt*uWear*.7);if(ed<.02*uWear&&vn(P*38.)>.35+ed*28.)discard;}
   {vec3 vd=normalize(vViewPosition);float fz=pow(1.-abs(dot(normalize(normal+dN*.5),vd)),2.6);emi+=uSunCol*(col*.35+.012)*fz*uFuzz*(.35+.65*dH);}`,
  leather: `
   #ifdef VCOL
   col*=vPaint.rgb;
   #endif
   vec3 an=normalize(vNl);dTri(normal,P,an,uLay,uK,uKs);float ed=vTrim,b1=fbm2(P*9.),scuff=smoothstep(.56,.74,fbm(P*13.+4.));col*=.58+.62*dH;col*=.78+.44*b1;col=mix(col,col*1.9+.018,scuff*.45);col=mix(col*1.75+.012,col,smoothstep(.0,.007,ed));ro+=(b1-.5)*.22+scuff*.16-dH*.10;
   if(uTrimW>0.){float w=.0006+fwidth(ed);float ln=smoothstep(.0021+w,.0012,abs(ed-uTrimW));float along=P.y+(P.x-P.z)*.8;float st=ln*smoothstep(.18,.26,abs(fract(along*95.)-.5));col=mix(col*(1.-.45*smoothstep(.0045,.001,abs(ed-uTrimW))),uTrim*.75,st);hgt+=st*1.3-ln*.6;}`,
  metal: `vec3 an=normalize(vNl);float ed=vTrim;float n=fbm(P*6.);
   #ifdef PAT_MAIL
   dTri(normal,P,an,5.,26.,1.3);col*=.10+1.15*dH;ro=mix(.62,.34,dH);
   #else
   dTri(normal,P,an,uLay,uK,uKs);col*=.70+.36*dH+.18*n;ro+=(n-.45)*.26+(1.-dH)*.20;
   #endif
   if(uTrimW>0.){float w=.0005+fwidth(ed);float tr=smoothstep(uTrimW+w,uTrimW-w,ed);float ln=smoothstep(.0011+w,.0005,abs(ed-uTrimW*1.45));float z=smoothstep(uTrimW*1.5,uTrimW*1.7,ed)*smoothstep(uTrimW*4.6,uTrimW*4.,ed);
    /* engraved scrollwork, filled with old dark wax */
    vec3 pw=P+.010*(vec3(vn(P*42.),vn(P*42.+5.),vn(P*42.+9.))-.5);float sc=sin(pw.x*150.)*sin(pw.y*150.)+sin(pw.y*150.+1.)*sin(pw.z*150.);float g=smoothstep(.16+w*60.,.05,abs(sc-.25))*z*uEng;g*=smoothstep(.0016,.0006,w);col=mix(col,uTrim*(.62+.45*dH),max(tr,ln));col=mix(col,col*.22,g);ro=mix(ro,.30+.1*n,tr);ro=mix(ro,.75,g);hgt+=tr*1.5-ln*.8-g*1.1;}
   {float ew=smoothstep(.0045,.0,ed)*(.4+.6*vn(P*70.));col=mix(col,col*1.5+.10,ew*.7);ro=mix(ro,.24,ew*.6);}
   if(uWear>0.){float g=smoothstep(.45,.75,fbm(P*3.7+4.));col=mix(col,col*vec3(.46,.38,.32),g*.6*uWear);ro+=g*.25*uWear;me-=g*.25*uWear;}`,
  /* tempered steel: long grind marks, a wandering temper line, bright bevels, and hour-signs cut down the fuller and filled with light */
  blade: `vec2 q=vUv2;float ed=vTrim;vec3 an=normalize(vNl);dTri(normal,P,an,4.,7.,.22);float gr=vn(vec3(q.x*900.,q.y*14.,1.))*.6+vn(vec3(q.x*2300.,q.y*30.,5.))*.4;float n=fbm(vec3(q.x*30.,q.y*9.,2.));col*=.80+.22*gr+.16*(n-.5);ro+=(gr-.5)*.16+(n-.5)*.18;hgt+=gr*.10;
   float tl=.0075+.0022*sin(q.y*95.)+.0025*vn(vec3(q.y*60.,3.,1.));float tm=smoothstep(tl+.0012,tl-.0006,ed);col=mix(col*.86,col*1.22+.03,tm);ro=mix(ro,ro+.07,tm);float ew=smoothstep(.0016,.0002,ed);col=mix(col,vec3(1.05),ew*.7);ro=mix(ro,.12,ew);
   float nick=smoothstep(.80,.9,vn(vec3(q.y*140.,q.x*40.,9.)))*smoothstep(.004,.0,ed);col*=1.-.45*nick;ro+=nick*.3;
   if(uTrimW>0.){float w=.0004+fwidth(ed);float ln=smoothstep(.0008+w,.0003,abs(ed-uTrimW*3.));col=mix(col,uTrim,ln);hgt-=ln*.5;}
   if(uEng>0.){float cell=.030;float ci=floor(q.y/cell);vec2 p2=vec2(q.x/.0085,(fract(q.y/cell)-.5)*2.6);float d=9.;for(int i=0;i<4;i++){float a=h21(vec2(ci,float(i)*3.1)),b=h21(vec2(ci+7.,float(i)*5.7));vec2 A=vec2(floor(a*3.)-1.,floor(fract(a*7.)*3.)-1.)*vec2(.62,.8),B=vec2(floor(b*3.)-1.,floor(fract(b*7.)*3.)-1.)*vec2(.62,.8);vec2 pa=p2-A,ba=B-A;float t=clamp(dot(pa,ba)/max(dot(ba,ba),1e-3),0.,1.);d=min(d,length(pa-ba*t));}
    float w=fwidth(p2.x)+.02;float rn=smoothstep(.15+w,.15-w*.5,d)*smoothstep(.12,.15,q.y)*step(h21(vec2(ci,9.)),.86)*(1.-smoothstep(.75,.95,q.y));rn*=step(.004,ed);float pu=.55+.45*sin(uTime*1.8-q.y*9.);col=mix(col,mix(col*.18,uGlowC*.5,step(.1,uGlow)),rn);hgt-=rn*1.2;ro=mix(ro,.7,rn);me=mix(me,.3,rn);emi+=uGlowC*rn*uGlow*(.5+1.3*pu);}`,
  wood: `vec3 an=normalize(vNl);dTri(normal,P.zxy*vec3(1.,1.,.25),an.zxy,7.,uK,uKs);col*=.55+.75*dH;col*=.8+.4*dV;ro+=.1-.2*dH;float ed=vTrim;col=mix(col*1.5,col,smoothstep(0.,.006,ed));`,
  hide: `
   #ifdef SHELL
   if(uShell>0.){if(vTrim<.08)discard;vec3 sq=P*uFd;vec3 si=floor(sq);float sh=fract(sin(dot(si,vec3(127.1,311.7,74.7)))*43758.5453);float sd=length(sq-si-.5);if(sh<uShell*.92||sd>.80*(1.-uShell*.75))discard;}
   #endif
   vec3 an=normalize(vNl);vec3 Q=vec3(P.z,-P.y,P.x)*uK;dTri(normal,Q,vec3(an.z,an.y,an.x),uLay,1.,uKs);float n=fbm(P*5.);vec3 c0=col;
   #ifdef VCOL
   col*=vPaint.rgb;
   #endif
   col*=.45+.85*dH;col*=.82+.36*dV;col*=.85+.3*n;
   #ifdef SHELL
   col*=mix(.55,1.22,uShell);
   #endif
   vec3 vd=normalize(vViewPosition);vec3 nn=normalize(normal+dN*.7);float fz=pow(1.-abs(dot(nn,vd)),2.2);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);emi+=uSunCol*col*fz*(.35+1.1*pow(max(dot(L,-vd)*.5+.5,0.),2.))*uFuzz;ro=.86-.18*dH;
   if(uGlow>0.){float gn=vn(P*vec3(7.,5.,7.)+3.),v=smoothstep(.045,.0,abs(gn-.52))*smoothstep(.35,.6,vn(P*2.3+9.));emi+=uGlowC*uGlow*v*(.6+.4*sin(uTime*1.4+P.z*5.));}`,
  porcelain: `float n=fbm(P*4.);if(uCrack>0.){vec2 v=voro(P*3.1+fbm2(P*6.)*.5);float g=smoothstep(.030,.010,v.y)*smoothstep(.40,.55,vn(P*2.3+5.));col=mix(col,uTrim,g);me=mix(me,1.,g);ro=mix(ro,.3,g);emi+=vec3(1.,.55,.16)*g*(.5+uGlow*.5);}col*=.86+.2*n;vec3 vd=normalize(vViewPosition);float fz=pow(1.-abs(dot(normal,vd)),2.5);col=mix(col,col*vec3(1.02,.84,.72),fz*.5);float ed=vTrim;if(uTrimW>0.){float tr=smoothstep(uTrimW,uTrimW-.002,ed);col=mix(col,uTrim,tr);me=mix(me,1.,tr);ro=mix(ro,.3,tr);hgt+=tr;}`,
  mask: `col*=.9+.14*fbm(P*6.);vec2 q=vUv2;float ex=abs(q.x)-.31;float eye=length(vec2(ex*1.,(q.y+.0)*1.9+ex*.35))-.165;float hol=smoothstep(.02,-.02,eye);float tear=smoothstep(.022,.012,abs(abs(q.x)-.31))*smoothstep(-1.05,-.8,q.y)*step(q.y,-.05)*.9;float br=smoothstep(.02,.008,abs(q.y-.30-.10*sin(clamp((abs(q.x)-.1)*4.,0.,3.1))))*step(.1,abs(q.x))*step(abs(q.x),.55);
   float lip=smoothstep(.02,-.01,length(vec2(q.x*.55,(q.y+.92)*1.6))-.085);col=mix(col,vec3(.55,.09,.08),lip*.85);col=mix(col,uTrim,max(tear,br));me=max(tear,br)*.9;col=mix(col,vec3(.004),hol);ro=mix(ro,.9,hol);emi+=uGlowC*uGlow*smoothstep(-.05,-.11,eye);ed_=vTrim;`,
  skin: `vec3 vd=normalize(vViewPosition);dTri(normal,P,normalize(vNl),16.,15.,.30);col*=.90+.14*dH;float n=vn(P*60.);ro=mix(.44,.60,n)-.05*dH;vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);float nl=dot(normal,L);emi+=col*vec3(.75,.20,.10)*exp(-pow((nl+.10)/.32,2.))*.20*uSunCol;float fz=pow(1.-max(dot(normal,vd),0.),4.);emi+=col*vec3(.5,.3,.25)*fz*.18;`,
  hair: `float u=vUv2.x,t=vUv2.y;float s=vn(vec3(u*26.,t*1.1,3.));float s2=vn(vec3(u*90.,t*2.4,8.));float ac=abs(fract(u*1.)*2.-1.);float lock=vn(vec3(floor(u*1.)*7.3,t*.7,1.));col*=vTrim*(.62+.62*s)*(.72+.52*s2)*(.80+.4*lock);col*=mix(.42,1.22,smoothstep(0.,.62,t));ro=.44+.22*s2;
   vec3 vd=normalize(vViewPosition);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);vec3 T;{vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);T=normalize(px*dFdy(vUv2.x)-py*dFdx(vUv2.x)+vec3(1e-7));}float sh=(s2-.5)*.42;vec3 H=normalize(L+vd);float th=dot(normalize(T+normal*sh),H);float sp=pow(sqrt(max(1.-th*th,0.)),90.);float th2=dot(normalize(T+normal*(sh-.24)),H);float sp2=pow(sqrt(max(1.-th2*th2,0.)),20.);
   float vis=.30+.70*smoothstep(-.3,.4,dot(normal,L));emi+=uSunCol*(sp*.34*(col*2.2+.045)+sp2*.30*col*2.6)*vis*.6;emi+=uSunCol*col*pow(max(dot(-vd,L),0.),4.)*1.1;vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);float th3=dot(normalize(T+normal*sh),normalize(up+vd));emi+=vec3(.30,.40,.52)*(col+.02)*pow(sqrt(max(1.-th3*th3,0.)),14.)*.09;
   float edge=smoothstep(1.,.62,ac+(s2-.5)*.5);float al=edge*(1.-smoothstep(.42,1.,t+(s-.5)*.55+(s2-.5)*.35))*smoothstep(-.02,.05,t);diffuseColor.a=al;if(al<.30)discard;`,
  eye: `vec2 q=vUv2;float r=length(q);float front=step(0.,vNz);float a=atan(q.y,q.x);float ir=.50;float fib=vn(vec3(a*9.,r*6.,1.))*.6+vn(vec3(a*30.,r*3.,5.))*.4;vec3 scl=vec3(.86,.81,.77)*(1.-.45*smoothstep(.50,1.,r));scl=mix(scl,vec3(.70,.30,.24),smoothstep(.62,1.,r)*.5*vn(vec3(a*14.,r*3.,2.)));vec3 vd=normalize(vViewPosition);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);
   vec3 iris=uTrim*(.55+1.3*fib)*mix(1.55,.42,smoothstep(.20,.50,r));iris+=uTrim*.9*smoothstep(.16,.0,length(q-vec2(.0,-.26)));iris=mix(iris,vec3(.004),smoothstep(.205,.18,r));iris*=smoothstep(.53,.44,r)*.88+.12;col=mix(scl,iris,smoothstep(ir+.035,ir-.02,r)*front);col*=mix(.38,1.,smoothstep(.60,.08,q.y));ro=mix(.24,.05,smoothstep(ir+.05,ir,r));
   float gl=smoothstep(.085,.05,length(q-vec2(-.17,.17)))+.5*smoothstep(.05,.02,length(q-vec2(.18,-.14)));emi+=vec3(1.,.95,.88)*gl*.75*front;`,
  /* ---- world ---- */
  stone: `
   #ifdef LOCAL
   vec3 W=vOP*uScale,bn=normalize(vNl);
   #else
   vec3 W=vWP*uScale,bn=normalize((vec4(normal,0.)*viewMatrix).xyz);
   #endif
   float n=fbm(W*.55),n2=fbm(W*2.7+9.),n3=vn(W*17.);col*=.62+.55*n+.22*(n2-.5);col=mix(col,uTint2,smoothstep(.5,.78,fbm(W*.9+20.))*.6);
   vec3 gn=normalize((vec4(normal,0.)*viewMatrix).xyz);dTri(normal,W,gn,9.,.42,1.15);float hS=dH;col*=.62+.62*dH;col*=.9+.2*dV;hgt+=n2*1.2;
   #ifdef PAT_BLOCK
   {vec2 b=abs(bn.y)>.6?W.xz*vec2(.5,.5):vec2(abs(bn.x)>abs(bn.z)?W.z:W.x,W.y)*vec2(.55,.95);float row=floor(b.y);b.x+=mod(row,2.)*.5+h21(vec2(row,3.))*.2;vec2 f=fract(b);vec2 id=floor(b);float m=min(min(f.x,1.-f.x)*1.7,min(f.y,1.-f.y));float j=smoothstep(.012,.05,m);col*=(.50+.5*j)*(.72+.5*h21(id));hgt+=j*3.;ro-=.08*h21(id+3.);}
   #endif
   #ifdef PAT_PAVE
   {vec2 p=W.xz*.62;float r=length(vWP.xz);vec2 f=fract(p),id=floor(p);float m=min(min(f.x,1.-f.x),min(f.y,1.-f.y));float j=smoothstep(.008,.045,m);col*=(.55+.45*j)*(.78+.42*h21(id));hgt+=j*2.2+h21(id)*.6;}
   #endif
   float moss=smoothstep(.35,.95,gn.y+(n2-.5)*1.1)*smoothstep(.42,.62,fbm(W*.35+40.));{float mk=moss*uMoss;if(mk>.02){vec3 k0=dN;dTri(normal,W,gn,13.,.9,1.5);col=mix(col,mix(vec3(.06,.075,.022),vec3(.24,.27,.09),dH)*(.7+.6*n2),mk);dN=mix(k0,dN,mk);hgt+=mk*dH*1.5;}}ro=mix(ro,.95,moss*uMoss);
   {float st=smoothstep(.45,.8,vn(vec3(W.x*1.7,W.y*.18,W.z*1.7)))*(1.-abs(gn.y));col*=1.-.32*st;}
   if(uCrack>0.){vec2 v=voro(W*.34+vec3(fbm2(W*1.3))*.9);float lim=.015*smoothstep(.42,.60,fbm2(W*.21+3.))*smoothstep(75.,22.,length(vViewPosition));float g=smoothstep(lim,lim*.35,v.y)*step(.001,lim)*uCrack;float pulse=.72+.28*sin(uTime*.9+W.x*.4+W.y*.6);col=mix(col,vec3(.95,.62,.24),g);me=mix(me,1.,g);ro=mix(ro,.28,g);emi+=vec3(1.,.58,.18)*g*(.55*pulse+uWorldPulse*2.5);hgt+=g*1.4;}`,
  water: `vec3 W=vWP;vec3 vd=normalize(vViewPosition);float dep=vNz;vec2 fl=vUv2;float sp=length(fl);vec2 d1=sp>.01?fl*uTime:vec2(uTime*.035,uTime*.022),d2=sp>.01?fl*uTime*.62+vec2(.3):vec2(-uTime*.027,uTime*.031);vec3 wn=vec3(0.,1.,0.);
   vec2 r1=texture(uDet,vec3((W.xz-d1)*.34,18.)).xy*2.-1.,r2=texture(uDet,vec3((W.zx-d2.yx)*.83+.4,18.)).xy*2.-1.,r3=texture(uDet,vec3((W.xz-d2)*.10,18.)).xy*2.-1.;vec2 rr=(r1*.45+r2*.35+r3*.6)*(.10+.12*min(sp,1.));normal=normalize((viewMatrix*vec4(normalize(wn+vec3(rr.x,0.,rr.y)),0.)).xyz);
   float fr=pow(1.-max(dot(normal,vd),0.),4.);float dk=1.-exp(-dep*1.5);col=mix(vec3(.10,.13,.085),vec3(.010,.040,.048),dk);float foam=smoothstep(.62,.95,fbm(vec3(W.xz*3.-d1*3.,uTime*.4))+.55*smoothstep(.22,.0,dep)+.22*min(sp,1.5)*smoothstep(.5,.1,dep));col=mix(col,vec3(.72,.76,.74),foam*.75);ro=mix(.045,.7,foam);me=0.;diffuseColor.a=clamp(mix(.10,.93,dk)+fr*.6+foam*.7,0.,1.)*smoothstep(.0,.05,dep);emi+=mix(uFogA,uFogB,.25)*fr*.20*(1.-foam);dN=vec3(0.);`,
  cliff: `vec3 W=vWP;float n=fbm(vec3(W.x*.12,W.y*.45,W.z*.12)),n2=fbm(W*.9),n3=fbm2(W*5.);col*=.45+.85*n+.3*(n2-.5);col=mix(col,uTint2,smoothstep(.45,.7,vn(vec3(W.x*.05,W.y*.9+n2*2.,W.z*.05)))*.55);vec3 gn=normalize((vec4(normal,0.)*viewMatrix).xyz);dTri(normal,W,gn,uLay,uK,uKs);col*=.52+.75*dH;col*=.85+.3*dV;hgt+=n2*4.;float gr=smoothstep(.55,.8,gn.y+(n2-.5)*.5);{float mk=gr*uMoss;if(mk>.02){vec3 k0=dN;dTri(normal,W,gn,12.,.8,1.2);col=mix(col,mix(vec3(.07,.055,.02),vec3(.36,.27,.10),dH)*(.6+.7*n2),mk);dN=mix(k0,dN,mk);}}`,
  ground: `vec3 W=vWP;float dist=length(vViewPosition);float n=fbm(W*.09),n2=fbm(W*.8),n3=fbm(W*4.);vec3 gn=normalize((vec4(normal,0.)*viewMatrix).xyz);float woods=vCol.b,ash=vCol.a;
   /* four soils from the surface library, height-blended so stones and leaves sit in the earth instead of cross-fading */
   vec2 gu=W.xz*.62,gr=mat2(.8,.6,-.6,.8)*W.xz*.17;vec3 acc=vec3(0.);float bh=0.;
   dUV(normal,gu,12.,1.25);vec3 nG=dN;float hG=dH,vG=dV;dN=vec3(0.);dUV(normal,gr,12.,.5);nG+=dN;hG=mix(hG,dH,.35);dN=vec3(0.);
   vec3 grass=mix(mix(vec3(.060,.045,.014),vec3(.40,.27,.085),hG),mix(vec3(.030,.034,.012),vec3(.21,.215,.070),hG),smoothstep(.35,.65,n));grass=mix(grass,grass*vec3(1.5,.92,.6),smoothstep(.5,.75,n2)*.6)*(.75+.5*vG);
   dUV(normal,W.xz*.45,10.,1.35);vec3 nD=dN;float hD=dH,vD=dV;dN=vec3(0.);vec3 dirt=mix(vec3(.075,.050,.034),vec3(.30,.225,.155),hD)*(.7+.6*vD)*(.8+.4*n2);
   float dk=clamp(vCol.r+(n2-.5)*.7*step(.02,vCol.r),0.,1.);dk=smoothstep(.0,1.,clamp((dk-.5)*3.2+.5+(hD-hG)*1.1*step(.03,dk)*step(dk,.97),0.,1.));
   col=mix(grass,dirt,dk);dN=mix(nG,nD,dk);float gh=mix(hG,hD,dk);
   if(woods>.01){dN=vec3(0.);dUV(normal,W.xz*.52,11.,1.5);vec3 nL=dN;float hL=dH,vL=dV;dN=vec3(0.);dUV(normal,W.xz*.8,13.,1.4);vec3 nM=dN;float hM=dH;vec3 lit=mix(vec3(.040,.026,.016),mix(vec3(.30,.13,.035),vec3(.34,.235,.075),vL),hL)*(.62+.5*n3);vec3 mos=mix(vec3(.018,.030,.012),vec3(.13,.20,.055),hM)*(.7+.6*n2);float mk=smoothstep(.46,.60,n2*.6+n*.5+(hM-hL)*.25);vec3 wc=mix(lit,mos,mk);wc=mix(wc,dirt*.72,dk*.85);float w=smoothstep(.35,.65,woods+(n2-.5)*.7*step(woods,.98));col=mix(col,wc,w);dN=mix(mix(nG,nD,dk),mix(mix(nL,nM,mk),nD,dk*.85),w);gh=mix(gh,mix(hL,hM,mk),w);}
   if(ash>.01){vec3 k0=dN;dN=vec3(0.);dUV(normal,W.xz*.46,15.,1.5);float hA=dH,vA=dV;dN=vec3(dN);vec3 kA=dN;dN=vec3(0.);dUV(normal,gu,12.,1.3);float hS=dH;float sf=smoothstep(.40,.60,n*.55+n2*.45+(hS-hA)*.18);vec3 ac=mix(mix(vec3(.020,.017,.019),mix(vec3(.115,.098,.096),vec3(.17,.125,.10),vA),hA),mix(vec3(.10,.092,.092),vec3(.27,.255,.25),hS),sf)*(.7+.6*n3);dN=mix(kA,dN,sf);hA=mix(hA,.6,sf*.9);float w=smoothstep(.35,.65,ash+(n2-.5)*.7*step(ash,.98));float em=smoothstep(.12,.02,hA)*smoothstep(.55,.72,n+n2*.25);col=mix(col,mix(ac,dirt*.8,dk*.6),w);dN=mix(k0,dN,w);gh=mix(gh,hA,w);emi+=vec3(1.,.27,.05)*em*w*(.55+.45*sin(uTime*.8+n*20.))*1.6;}
   col*=.80+.40*n3;ro=.96-.10*gh;vec3 rock=mix(vec3(.13,.115,.105),vec3(.36,.32,.275),fbm(vec3(W.x*.3,W.y*1.3,W.z*.3)));gh*=1.2;
   float pv=smoothstep(.38,.62,vCol.g+(n2-.5)*.75*step(vCol.g,.985)+(n3-.5)*.12*step(vCol.g,.985));
   if(pv>0.){vec2 c=W.x<-60.?vec2(-86.,0.):W.x>60.?vec2(86.,0.):W.z<-110.?vec2(0.,-142.):vec2(0.,0.);vec2 q=W.xz-c;float r=length(q);float lim=W.x<-60.?8.:W.x>60.?29.5:W.z<-110.?33.:45.;vec2 f,id;float inl=0.;float gate=step(r,lim)*step(W.z,43.)*(1.-step(-111.,W.z)*step(W.z,-41.));
    if(gate>.5){float a=atan(q.y,q.x);float rw=1.55;float rg=floor(r/rw);float cnt=max(6.,floor(rg*rw*6.2832/2.3));float u=(a/6.2832+.5)*cnt+mod(rg,2.)*.5;id=vec2(floor(u),rg+c.x);f=vec2(fract(u),fract(r/rw));
     float R=lim;float h12=abs(fract(a/6.2832*12.+.5)-.5)*r*6.2832/12.;float l1=abs(r-R*.62),l2=abs(r-R*.30),l3=abs(r-R*.66);inl=max(max(smoothstep(.09,.05,l1),smoothstep(.05,.02,l3)),max(smoothstep(.09,.05,l2),smoothstep(.07,.04,h12)*step(R*.62,r)*step(r,R*.80)));float h60=abs(fract(a/6.2832*60.+.5)-.5)*r*6.2832/60.;inl=max(inl,smoothstep(.04,.02,h60)*step(R*.62,r)*step(r,R*.665));}
    else{vec2 p=W.xz*vec2(.45,.62);p.x+=mod(floor(p.y),2.)*.5;id=floor(p);f=fract(p);}
    float m=min(min(f.x,1.-f.x)*1.4,min(f.y,1.-f.y));float jw=.02+.03*n2;float jn=smoothstep(jw*.4,jw+.03,m);float hv=h21(id);vec3 kN=dN;dN=vec3(0.);dUV(normal,W.xz*.55+hv*7.,9.,1.1);vec3 nP=dN*jn;float hP=dH;dN=mix(kN,nP,pv);vec3 st=mix(vec3(.27,.235,.20),vec3(.47,.41,.335),hv*.7+n*.3);st*=(.42+.72*hP)*(.8+.4*n2);st=mix(st,vec3(.22,.24,.21),smoothstep(.5,.75,n)*.5);float sunk=step(.90,h21(id+7.7));st*=1.-.35*sunk;vec3 jc=mix(vec3(.10,.085,.06),grass*.9,smoothstep(.42,.6,n+n2*.2-.05));st=mix(jc,st,jn);
    float g=inl*smoothstep(.34,.48,n2+hv*.18);float cr=0.;if(uCrack>0.){vec2 v=voro(vec3(W.x*.16,W.y*.1,W.z*.16)+fbm2(W*.5)*.8);float lm=.016*smoothstep(.44,.6,vn(W*.07+3.))*smoothstep(80.,24.,length(vViewPosition));cr=smoothstep(lm,lm*.3,v.y)*step(.002,lm);}
    float pul=.72+.28*sin(uTime*.9+W.x*.3);st=mix(st,vec3(.86,.55,.2),max(g*.85,cr));me=max(g*.9,cr)*pv;ro=mix(mix(.93,.78-.28*hP*hv,jn),.34,max(g,cr)*pv);emi+=vec3(1.,.55,.16)*cr*pv*(.8*pul+uWorldPulse*3.);col=mix(col,st,pv);gh=mix(gh,jn*3.2+hv*1.2-sunk*1.5+g*.8,pv);}
   {float rk=smoothstep(.80,.62,gn.y+(n2-.5)*.18)*(1.-pv);if(rk>.01){vec3 k0=dN;dN=vec3(0.);dTri(normal,W,gn,14.,.22,1.5);col=mix(col,rock*(.45+.85*dH),rk);dN=mix(k0,dN,rk);}}hgt+=gh;`,
  glowglass: `vec3 vd=normalize(vViewPosition);float fz=pow(1.-abs(dot(normal,vd)),2.);emi+=uTrim*uGlow*(.35+1.3*fz+.5*vn(vWP*3.+uTime*.4));`,
};
/** wind-driven, light-transmitting vegetation and torn cloth. mode: 0 leaves, 1 grass, 2 banner */
export function foliage(o: { map?: THREE.Texture; a: string; b: string; mode: number; amp?: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: o.map ?? null, alphaTest: o.map ? .45 : 0, side: THREE.DoubleSide, roughness: .8, color: '#fff' }); m.envMapIntensity = .75; const u = { uA: { value: new THREE.Color(o.a) }, uB: { value: new THREE.Color(o.b) }, uAmp: { value: o.amp ?? 1 } }; m.userData.u = u;
  const pc = o.mode > 2; m.onBeforeCompile = sh => { bindGlobals(sh); Object.assign(sh.uniforms, u);
    const sway = `vec4 w4=modelMatrix*${o.mode !== 2 ? 'instanceMatrix*' : ''}vec4(transformed,1.);vWP=w4.xyz;vH=position.y;float gust=sin(uTime*1.1+w4.x*.13+w4.z*.09)*.5+.5;float fl=sin(uTime*2.7+w4.x*1.3+w4.z*1.7+w4.y);
     ${o.mode === 3 ? 'transformed+=vec3(fl*.05,sin(uTime*3.1+w4.x*2.+w4.z)*.04,cos(uTime*2.3+w4.z*1.6)*.04)*(.5+gust)*uAmp;transformed.xz+=uWind*gust*.012*position.y*uAmp;' : o.mode === 4 ? 'float hk=min(position.y*position.y,1.4)*uAmp;vec2 bend=uWind*(.2+.8*gust)*.34+vec2(fl,-fl)*.06;vec3 pd=w4.xyz-uPlayer;float pr=1.-smoothstep(.15,1.1,length(pd.xz));bend+=normalize(pd.xz+1e-3)*pr*1.1;transformed.xz+=bend*hk;transformed.y-=dot(bend,bend)*hk*.3;' : o.mode === 0 ? 'transformed+=vec3(fl*.045,sin(uTime*3.3+w4.x*2.+w4.z)*.035,fl*.03)*(.6+gust)*uAmp;' : o.mode === 1 ? 'float hk=position.y*position.y;vec2 bend=uWind*(.25+.85*gust)*.55+vec2(fl,-fl)*.07;vec3 pd=w4.xyz-uPlayer;float pr=1.-smoothstep(.2,1.25,length(pd.xz));bend+=normalize(pd.xz+1e-3)*pr*1.5;transformed.xz+=bend*hk;transformed.y-=dot(bend,bend)*hk*.35;' : 'float hk=1.-uv.y;transformed.z+=sin(uTime*1.6+position.y*1.1+w4.x)*.28*hk*uAmp+gust*.3*hk;transformed.x+=sin(uTime*1.1+position.y*.7)*.09*hk;'}`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime,uAmp;uniform vec2 uWind;uniform vec3 uPlayer;varying vec3 vWP;varying float vH;varying vec2 vU;${pc ? 'attribute vec4 pc;varying vec4 vPc;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvU=uv;${pc ? 'vPc=pc;' : ''}${sway}`);
    if (o.mode === 1) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(vec3(normal.x*.3,1.,normal.z*.3));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uA,uB;varying vec3 vWP;varying float vH;varying vec2 vU;${pc ? 'varying vec4 vPc;' : ''}${NOISE}`).replace('#include <normal_fragment_begin>', o.mode === 1 || pc ? 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;' : '#include <normal_fragment_begin>').replace('#include <emissivemap_fragment>', `{float n=vn(vWP*.35),n2=vn(vWP*2.1);vec3 col=mix(uA,uB,smoothstep(.25,.75,n*.7+n2*.3))*diffuseColor.rgb;vec3 vd=normalize(vViewPosition);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);float tr=pow(max(dot(-vd,L),0.),3.);
     ${o.mode === 1 ? 'col*=mix(.28,1.25,smoothstep(0.,.85,vH));tr*=smoothstep(.1,.9,vH);' : ''}${o.mode === 2 ? 'float ed=abs(vU.x-.5);float tn=vn(vec3(vU.x*9.,vU.y*3.,2.));if(vU.y<.12+.30*tn-(.5-ed)*.2)discard;float tm=smoothstep(.40,.41,ed)*smoothstep(.455,.445,ed);vec2 q=(vU-vec2(.5,.62))*vec2(2.,5.);float rr=length(q);float em=smoothstep(.05,.03,abs(rr-.55))+smoothstep(.04,.02,abs(q.x*q.y))*step(rr,.5)*step(.1,rr);col=mix(col*(.7+.5*n2),vec3(.62,.40,.14),clamp(tm+em,0.,1.)*smoothstep(.3,.5,n2+.15));' : ''}
     ${pc ? 'float raw=step(.001,vPc.r+vPc.g+vPc.b);col=mix(col,min(vPc.rgb,vec3(.9)),raw)*mix(.22,1.12,vPc.a);totalEmissiveRadiance+=vPc.rgb*raw*step(1.,max(vPc.r,max(vPc.g,vPc.b)))*(.75+.25*sin(uTime*1.3+vWP.x*2.+vWP.z));tr*=vPc.a;' : ''}
     diffuseColor.rgb=col;totalEmissiveRadiance+=uSunCol*col*(tr*1.5+.10);}`); };
  m.customProgramCacheKey = () => 'fol' + o.mode + (o.map ? 'm' : ''); return m;
}
/** default surface-library layer, tiles per metre and relief for each kind */
const DEF: Record<string, [Layer, number, number]> = { cloth: ['linen', 11, 1], cloth_b: ['satin', 9, .7], leather: ['leather', 8, .9], metal: ['metal', 5.5, .30], blade: ['metal', 7, .2], wood: ['wood', 3, .9], hide: ['fur', 3.4, 1.1], stone: ['stone', .42, 1.1], cliff: ['strata', .16, 1.7] };
/** Factory for every lit material in the game. */
/** what use does to things: grease and dust gather where light does not reach, edges are rubbed bare */
const CHAR_AGE = (k: string) => k === 'eye' || k === 'water' || k === 'blade' ? '' : `{float a_=smoothstep(.02,.92,ao_),gr=1.-a_;${k === 'metal' ? 'col=mix(col,col*vec3(.30,.25,.21),gr*.85);ro+=gr*.30;me-=gr*.25;float cw=smoothstep(.10,.42,cv_+(vn(P*55.)-.5)*.30);col=mix(col,col*1.35+.05,cw*.7);ro=mix(ro,.26,cw*.6);' : k === 'leather' ? 'col*=mix(vec3(.36,.30,.27),vec3(1.),a_);float cw=smoothstep(.08,.40,cv_+(vn(P*45.)-.5)*.35);col=mix(col,col*1.9+.022,cw*.55);ro+=cw*.12+gr*.10;' : k === 'cloth' ? 'col*=mix(vec3(.34,.33,.38),vec3(1.),a_);float cw=smoothstep(.12,.5,cv_+(vn(P*38.)-.5)*.3);col=mix(col,col*1.28+.008,cw*.5);' : k === 'skin' ? 'col*=mix(vec3(.62,.46,.42),vec3(1.),a_);emi*=mix(.15,1.,a_);' : k === 'hair' ? 'col*=mix(.40,1.,a_);emi*=mix(.25,1.,a_);' : 'col*=mix(vec3(.42,.36,.32),vec3(1.),a_);'}}`;
export function surface(o: SurfOpts, skinned = false): THREE.MeshStandardMaterial {
  const char = ['cloth', 'leather', 'metal', 'porcelain', 'mask', 'skin', 'hair', 'eye', 'wood', 'hide', 'blade', 'water'].includes(o.kind); const dl = DEF[o.kind + (o.pattern === 'brocade' ? '_b' : '')] ?? DEF[o.kind] ?? ['stone', .4, 1];
  const m = new THREE.MeshStandardMaterial({ color: o.map ? '#ffffff' : o.color, roughness: o.rough ?? .8, metalness: o.metal ?? 0, map: o.map ?? null, side: o.side ?? (o.kind === 'cloth' || o.kind === 'hair' || o.kind === 'metal' ? THREE.DoubleSide : THREE.FrontSide) });
  m.envMapIntensity = o.kind === 'metal' ? 1.25 : .8;
  const u = { uTrim: { value: new THREE.Color(o.kind === 'eye' ? (o.irisColor ?? '#6b4a24') : (o.trim ?? '#d8a955')) }, uTrimW: { value: o.trimw ?? 0 }, uWear: { value: o.wear ?? 0 }, uCrack: { value: o.crack ?? 0 }, uGlow: { value: o.glow ?? 0 }, uGlowC: { value: new THREE.Color('#ffb45a') }, uTint2: { value: new THREE.Color(o.tint2 ?? '#8d7a62') }, uScale: { value: o.scale ?? 1 }, uMoss: { value: o.moss ?? 1 }, uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(1, .9, .75) }, uDissolve: { value: 0 }, uRim: { value: char ? .55 : 0 }, uLay: { value: LAY[o.layer ?? dl[0]] }, uK: { value: (o.k ?? dl[1]) * (o.kind === 'cloth' ? 1.8 : 1) }, uKs: { value: (o.ks ?? dl[2]) * (o.kind === 'cloth' ? .7 : 1) }, uFuzz: { value: o.fuzz ?? .5 }, uMot: { value: o.motif ?? 7.5 }, uEng: { value: o.engrave ?? 0 }, uDet };
  if (o.kind === 'hair') { m.alphaToCoverage = true; u.uRim.value *= .35; } if (o.kind === 'water') { m.transparent = true; m.depthWrite = false; m.envMapIntensity = 1.5; u.uRim.value = 0; }
  m.userData.u = u; const defs: any = (m as any).defines = { ...((m as any).defines ?? {}) }; if (o.pattern) defs['PAT_' + o.pattern.toUpperCase()] = 1; if (char) defs.IS_CHAR = 1; if (o.local) defs.LOCAL = 1; if (o.vcol) defs.VCOL = 1; if (o.shell !== undefined) { defs.SHELL = 1; (u as any).uShell = { value: o.shell }; (u as any).uFur = { value: o.fur ?? .03 }; (u as any).uFd = { value: o.fd ?? 170 }; }
  m.onBeforeCompile = sh => {
    bindGlobals(sh); Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
#ifdef IS_CHAR
attribute float trim;attribute vec2 ax;varying vec2 vAx;
#endif
#ifdef SHELL
uniform float uShell,uFur;
#endif
varying float vTrim;varying vec3 vOP,vWP,vTan;varying vec2 vUv2;varying float vNz;varying vec3 vNl;${o.kind === 'ground' ? 'attribute vec4 gcol;varying vec4 vCol;' : ''}${o.vcol ? 'attribute vec3 paint;varying vec3 vPaint;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef SHELL
transformed+=(normal*uShell+vec3(0.,-.42,-.55)*uShell*uShell)*uFur*trim;
#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef IS_CHAR
vTrim=trim;vAx=ax;
#else
vTrim=1.;
#endif
vOP=position;vUv2=uv;vNz=normal.z;vNl=normal;${o.kind === 'ground' ? 'vCol=gcol;' : ''}${o.vcol ? 'vPaint=paint;' : ''}
vec4 wp_=vec4(transformed,1.);
#ifdef USE_INSTANCING
wp_=instanceMatrix*wp_;
#endif
vWP=(modelMatrix*wp_).xyz;
#ifdef IS_CHAR
vTan=normalMatrix*vec3(0.,-1.,0.);
#endif`);
    if (char) sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', (o.kind === 'hair' ? 'reflectedLight.indirectSpecular*=.22;reflectedLight.directSpecular*=.22;reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,diffuseColor.rgb*dot(reflectedLight.indirectDiffuse,vec3(.333))/max(dot(diffuseColor.rgb,vec3(.333)),.004),.6);' : '') + 'if(vAx.x+vAx.y>.001){float a1=mix(.25,1.,smoothstep(.0,.85,vAx.x));reflectedLight.indirectDiffuse*=a1;reflectedLight.indirectSpecular*=a1*a1;reflectedLight.directSpecular*=mix(.45,1.,a1);}');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
#define USE_CUSTOM 1
varying float vTrim;varying vec3 vOP,vWP,vTan;varying vec2 vUv2;varying float vNz;varying vec3 vNl;
#ifdef IS_CHAR
varying vec2 vAx;
#endif
${o.kind === 'ground' ? 'varying vec4 vCol;' : ''}${o.vcol ? 'varying vec3 vPaint;' : ''}
#ifdef SHELL
uniform float uShell,uFd;
#endif
uniform float uLay,uK,uKs,uFuzz,uMot,uEng;uniform vec3 uTrim,uGlowC,uTint2,uFlashC;uniform float uTrimW,uWear,uCrack,uGlow,uScale,uMoss,uFlash,uDissolve,uRim,uWorldPulse;
${NOISE}`).replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${BUMP}\n${DETAIL_GLSL}`)
      .replace('#include <emissivemap_fragment>', `
{vec3 col=diffuseColor.rgb,emi=vec3(0.);float ro=roughnessFactor,me=metalnessFactor,hgt=0.,ed_=1.,ao_=1.,cv_=0.;
#ifdef IS_CHAR
if(vAx.x+vAx.y>.001){ao_=vAx.x;cv_=vAx.y*2.-1.;}
#endif
vec3 P=vOP;dN=vec3(0.);dH=.5;dV=.5;
${BODY[o.kind] ?? ''}
normal=normalize(bump(normal,hgt,${char ? '.0016' : '.012'})+dN);
${char ? CHAR_AGE(o.kind) : ''}
diffuseColor.rgb=col;roughnessFactor=clamp(ro,.05,1.);metalnessFactor=clamp(me,0.,1.);totalEmissiveRadiance+=emi;
#ifdef IS_CHAR
{vec3 vd=normalize(vViewPosition);float fr=pow(1.-max(dot(normal,vd),0.),3.);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);totalEmissiveRadiance+=uSunCol*fr*uRim*(.25+.75*max(dot(L,-vd)*.5+.5,0.))*(.15+col);
totalEmissiveRadiance+=uFlashC*uFlash*(.4+fr*2.);
if(uDissolve>0.){float dn=fbm(vOP*7.);if(dn<uDissolve)discard;totalEmissiveRadiance+=vec3(1.,.6,.2)*smoothstep(uDissolve+.07,uDissolve,dn)*5.;}}
#endif
}`);
  };
  m.customProgramCacheKey = () => o.kind + (o.pattern ?? '') + (skinned ? 's' : '') + (o.local ? 'l' : '') + (o.map ? 'm' : '') + (o.vcol ? 'v' : '') + (o.shell !== undefined ? 'h' : '');
  return m;
}
