import * as THREE from 'three';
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
export interface SurfOpts { kind: string; color: string; trim?: string; rough?: number; metal?: number; pattern?: string; trimw?: number; wear?: number; crack?: number; map?: THREE.Texture; glow?: number; side?: THREE.Side; irisColor?: string; tint2?: string; scale?: number; local?: boolean; moss?: number }
const BODY: Record<string, string> = {
  cloth: `float e=vTrim;float fold=fbm2(P*5.);float wv=0.;
   #ifdef PAT_WEAVE
   vec2 q=vUv2*220.;wv=(sin(q.x)*.5+.5)*(sin(q.y)*.5+.5);
   #endif
   #ifdef PAT_BROCADE
   {vec2 c=vUv2*5.5;vec2 id=floor(c);c.x+=mod(id.y,2.)*.5;vec2 f=fract(c)-.5;float a=atan(f.y,f.x),r=length(f);float pet=r-(.24+.09*cos(a*4.)+.03*cos(a*8.));float ring=abs(r-.40)-.012;float m=max(smoothstep(.02,-.02,pet)-smoothstep(.0,-.05,pet+.08),smoothstep(.012,-.004,ring));
    col=mix(col,col*1.75+uTrim*.05,m*.75);ro-=m*.22;hgt+=m*.25;vec2 q=vUv2*260.;wv=(sin(q.x)*.5+.5)*.6;}
   #endif
   col*=.78+.42*fold;hgt+=wv*.25+fbm2(P*26.)*.3;col*=.86+.2*wv;ro+=.05*fold;
   float ed=e+(vn(P*60.)-.5)*.0035*uWear;
   if(uTrimW>0.){float a=uTrimW*.35,b=uTrimW*1.25;float tr=smoothstep(a-.0015,a,ed)*smoothstep(b,b-.0015,ed);float st=.75+.25*sin(vUv2.x*420.+vUv2.y*420.);float fine=smoothstep(b+.004,b+.005,ed)*smoothstep(b+.008,b+.007,ed);tr=max(tr,fine);tr*=mix(1.,smoothstep(.35,.6,vn(P*14.)),uWear*.8);
    col=mix(col,uTrim*st,tr);me=mix(me,.85,tr);ro=mix(ro,.38,tr);hgt+=tr*.9;}
   if(uWear>0.){float dirt=smoothstep(.45,.0,vOP.y)*.55+fbm2(P*9.)*.25;col=mix(col,vec3(.10,.08,.06),dirt*uWear*.7);if(ed<.02*uWear&&vn(P*38.)>.35+ed*28.)discard;}
   {vec3 vd=normalize(vViewPosition);float fz=pow(1.-abs(dot(normal,vd)),3.);col+=col*fz*1.1;}`,
  leather: `vec2 v=voro(P*95.);hgt+=smoothstep(.0,.25,v.y)*.35+fbm2(P*18.)*.5;col*=.72+.5*fbm2(P*12.);float ed=vTrim;col=mix(col*1.5,col,smoothstep(.0,.012,ed));ro+=(vn(P*30.)-.5)*.18;
   if(uTrimW>0.){float st=smoothstep(.0025,.0015,abs(ed-uTrimW))*step(.4,fract((P.x+P.y+P.z)*60.));col=mix(col,uTrim*.8,st);hgt+=st*.5;}`,
  metal: `float n=fbm(P*7.);float sc=vn(vec3(P.x*140.,P.y*18.,P.z*140.));col*=.72+.5*n;ro+=(n-.45)*.35+(sc-.5)*.12;hgt+=sc*.08+fbm2(P*22.)*.25*(.4+uWear);float ed=vTrim;
   #ifdef PAT_MAIL
   {vec2 q=vUv2*70.;q.x+=mod(floor(q.y),2.)*.5;vec2 f=fract(q)-.5;float r=length(f);float m=smoothstep(.5,.4,r)*smoothstep(.18,.3,r);hgt+=m*2.;col*=.35+m*.9;}
   #endif
   if(uTrimW>0.){float tr=smoothstep(uTrimW,uTrimW-.002,ed);float ln=smoothstep(.0018,.0008,abs(ed-uTrimW*1.7));col=mix(col,uTrim*(.8+.3*n),max(tr,ln));hgt+=tr*.9-ln*.4;ro=mix(ro,.3,tr);}
   if(uWear>0.){float g=smoothstep(.45,.75,fbm(P*3.7+4.));col=mix(col,col*vec3(.42,.36,.32),g*.75*uWear);ro+=g*.25*uWear;me-=g*.25*uWear;}`,
  porcelain: `float n=fbm(P*4.);if(uCrack>0.){vec2 v=voro(P*3.1+fbm2(P*6.)*.5);float g=smoothstep(.030,.010,v.y)*smoothstep(.40,.55,vn(P*2.3+5.));col=mix(col,uTrim,g);me=mix(me,1.,g);ro=mix(ro,.3,g);emi+=vec3(1.,.55,.16)*g*(.5+uGlow*.5);}col*=.86+.2*n;vec3 vd=normalize(vViewPosition);float fz=pow(1.-abs(dot(normal,vd)),2.5);col=mix(col,col*vec3(1.02,.84,.72),fz*.5);float ed=vTrim;if(uTrimW>0.){float tr=smoothstep(uTrimW,uTrimW-.002,ed);col=mix(col,uTrim,tr);me=mix(me,1.,tr);ro=mix(ro,.3,tr);hgt+=tr;}`,
  mask: `col*=.9+.14*fbm(P*6.);vec2 q=vUv2;float ex=abs(q.x)-.31;float eye=length(vec2(ex*1.,(q.y+.0)*1.9+ex*.35))-.165;float hol=smoothstep(.02,-.02,eye);float tear=smoothstep(.022,.012,abs(abs(q.x)-.31))*smoothstep(-1.05,-.8,q.y)*step(q.y,-.05)*.9;float br=smoothstep(.02,.008,abs(q.y-.30-.10*sin(clamp((abs(q.x)-.1)*4.,0.,3.1))))*step(.1,abs(q.x))*step(abs(q.x),.55);
   float lip=smoothstep(.02,-.01,length(vec2(q.x*.55,(q.y+.92)*1.6))-.085);col=mix(col,vec3(.55,.09,.08),lip*.85);col=mix(col,uTrim,max(tear,br));me=max(tear,br)*.9;col=mix(col,vec3(.004),hol);ro=mix(ro,.9,hol);emi+=uGlowC*uGlow*smoothstep(-.05,-.11,eye);ed_=vTrim;`,
  skin: `vec3 vd=normalize(vViewPosition);hgt+=fbm2(P*320.)*.10+vn(P*140.)*.08;float n=vn(P*60.);ro=mix(.42,.60,n);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);float nl=dot(normal,L);emi+=col*vec3(.75,.20,.10)*exp(-pow((nl+.12)/.30,2.))*.30*uSunCol;float fz=pow(1.-max(dot(normal,vd),0.),4.);emi+=col*vec3(.5,.3,.25)*fz*.18;`,
  hair: `float u=vUv2.x,t=vUv2.y;float s=vn(vec3(u*22.,t*1.3,3.));float s2=vn(vec3(u*70.,t*3.,8.));float ac=abs(fract(u*1.)*2.-1.);col*=vTrim*(.55+.75*s)*(.75+.5*s2);col*=mix(.55,1.18,smoothstep(0.,.55,t));ro=.42+.25*s2;
   vec3 vd=normalize(vViewPosition);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);vec3 T=normalize(vTan);float sh=(s2-.5)*.35;vec3 H=normalize(L+vd);float th=dot(normalize(T+normal*sh),H);float sp=pow(sqrt(max(1.-th*th,0.)),70.);float th2=dot(normalize(T+normal*(sh-.22)),H);float sp2=pow(sqrt(max(1.-th2*th2,0.)),18.);
   float vis=.35+.65*smoothstep(-.3,.4,dot(normal,L));emi+=uSunCol*(sp*.35+sp2*.28*col*2.2)*vis*.55;emi+=uSunCol*col*pow(max(dot(-vd,L),0.),5.)*.9;
   float al=(t>.55?1.-smoothstep(.55,1.,t)*.9:1.);if(s*.6+s2*.5>al+.12)discard;`,
  eye: `vec2 q=vUv2;float r=length(q);float front=step(0.,vNz);float a=atan(q.y,q.x);float ir=.47;float fib=vn(vec3(a*9.,r*6.,1.))*.6+vn(vec3(a*30.,r*3.,5.))*.4;vec3 scl=vec3(.80,.74,.70)*(1.-.35*smoothstep(.55,1.,r));vec3 iris=uTrim*(.45+1.1*fib)*mix(1.25,.55,smoothstep(.2,.46,r));iris=mix(iris,vec3(.005),smoothstep(.19,.165,r));iris*=smoothstep(.50,.42,r)*.85+.15;col=mix(scl,iris,smoothstep(ir+.03,ir-.02,r)*front);col*=mix(.45,1.,smoothstep(.55,.05,q.y));ro=mix(.28,.06,smoothstep(ir+.05,ir,r));`,
  /* ---- world ---- */
  stone: `
   #ifdef LOCAL
   vec3 W=vOP*uScale,bn=normalize(vNl);
   #else
   vec3 W=vWP*uScale,bn=normalize((vec4(normal,0.)*viewMatrix).xyz);
   #endif
   float n=fbm(W*.55),n2=fbm(W*2.7+9.),n3=vn(W*17.);col*=.62+.55*n+.22*(n2-.5);col=mix(col,uTint2,smoothstep(.5,.78,fbm(W*.9+20.))*.6);
   vec3 gn=normalize((vec4(normal,0.)*viewMatrix).xyz);hgt+=n2*1.6+n3*.4;
   #ifdef PAT_BLOCK
   {vec2 b=abs(bn.y)>.6?W.xz*vec2(.5,.5):vec2(abs(bn.x)>abs(bn.z)?W.z:W.x,W.y)*vec2(.55,.95);float row=floor(b.y);b.x+=mod(row,2.)*.5+h21(vec2(row,3.))*.2;vec2 f=fract(b);vec2 id=floor(b);float m=min(min(f.x,1.-f.x)*1.7,min(f.y,1.-f.y));float j=smoothstep(.012,.05,m);col*=(.50+.5*j)*(.80+.36*h21(id));hgt+=j*3.;}
   #endif
   #ifdef PAT_PAVE
   {vec2 p=W.xz*.62;float r=length(vWP.xz);vec2 f=fract(p),id=floor(p);float m=min(min(f.x,1.-f.x),min(f.y,1.-f.y));float j=smoothstep(.008,.045,m);col*=(.55+.45*j)*(.78+.42*h21(id));hgt+=j*2.2+h21(id)*.6;}
   #endif
   float moss=smoothstep(.35,.95,gn.y+(n2-.5)*1.1)*smoothstep(.42,.62,fbm(W*.35+40.));col=mix(col,vec3(.19,.20,.09)*(.6+.9*n2),moss*uMoss);ro=mix(ro,.95,moss*uMoss);
   {float st=smoothstep(.45,.8,vn(vec3(W.x*1.7,W.y*.18,W.z*1.7)))*(1.-abs(gn.y));col*=1.-.32*st;}
   if(uCrack>0.){vec2 v=voro(W*.34+vec3(fbm2(W*1.3))*.9);float lim=.015*smoothstep(.42,.60,fbm2(W*.21+3.))*smoothstep(75.,22.,length(vViewPosition));float g=smoothstep(lim,lim*.35,v.y)*step(.001,lim)*uCrack;float pulse=.72+.28*sin(uTime*.9+W.x*.4+W.y*.6);col=mix(col,vec3(.95,.62,.24),g);me=mix(me,1.,g);ro=mix(ro,.28,g);emi+=vec3(1.,.58,.18)*g*(.55*pulse+uWorldPulse*2.5);hgt+=g*1.4;}`,
  cliff: `vec3 W=vWP;float n=fbm(vec3(W.x*.12,W.y*.45,W.z*.12)),n2=fbm(W*.9),n3=fbm2(W*5.);col*=.45+.85*n+.3*(n2-.5);col=mix(col,uTint2,smoothstep(.45,.7,vn(vec3(W.x*.05,W.y*.9+n2*2.,W.z*.05)))*.55);vec3 gn=normalize((vec4(normal,0.)*viewMatrix).xyz);hgt+=n2*5.+n3*1.4;float gr=smoothstep(.55,.8,gn.y+(n2-.5)*.5);col=mix(col,vec3(.34,.25,.10)*(.6+.8*n2),gr*uMoss);`,
  ground: `vec3 W=vWP;float n=fbm(W*.09),n2=fbm(W*.8),n3=fbm(W*4.);vec3 gn=normalize((vec4(normal,0.)*viewMatrix).xyz);vec3 grass=mix(vec3(.25,.17,.055),vec3(.12,.125,.045),smoothstep(.35,.65,n));grass=mix(grass,vec3(.36,.20,.055),smoothstep(.55,.75,n2)*.5);vec3 dirt=mix(vec3(.17,.115,.075),vec3(.27,.20,.135),n2);vec3 rock=mix(vec3(.17,.15,.14),vec3(.33,.29,.25),fbm(vec3(W.x*.3,W.y*1.3,W.z*.3)));
   col=mix(grass,dirt,clamp(vCol.r+(n2-.5)*.7*step(.02,vCol.r),0.,1.));col*=.72+.55*n3;ro=.95;float gh=n3*2.2+n2*3.;
   float pv=smoothstep(.38,.62,vCol.g+(n2-.5)*.75*step(vCol.g,.985)+(n3-.5)*.12*step(vCol.g,.985));
   if(pv>0.){vec2 c=W.x<-60.?vec2(-86.,0.):W.x>60.?vec2(86.,0.):W.z<-110.?vec2(0.,-142.):vec2(0.,0.);vec2 q=W.xz-c;float r=length(q);float lim=W.x<-60.?8.:W.x>60.?29.5:W.z<-110.?33.:45.;vec2 f,id;float inl=0.;float gate=step(r,lim)*step(W.z,43.)*(1.-step(-111.,W.z)*step(W.z,-41.));
    if(gate>.5){float a=atan(q.y,q.x);float rw=1.55;float rg=floor(r/rw);float cnt=max(6.,floor(rg*rw*6.2832/2.3));float u=(a/6.2832+.5)*cnt+mod(rg,2.)*.5;id=vec2(floor(u),rg+c.x);f=vec2(fract(u),fract(r/rw));
     float R=lim;float h12=abs(fract(a/6.2832*12.+.5)-.5)*r*6.2832/12.;float l1=abs(r-R*.62),l2=abs(r-R*.30),l3=abs(r-R*.66);inl=max(max(smoothstep(.09,.05,l1),smoothstep(.05,.02,l3)),max(smoothstep(.09,.05,l2),smoothstep(.07,.04,h12)*step(R*.62,r)*step(r,R*.80)));float h60=abs(fract(a/6.2832*60.+.5)-.5)*r*6.2832/60.;inl=max(inl,smoothstep(.04,.02,h60)*step(R*.62,r)*step(r,R*.665));}
    else{vec2 p=W.xz*vec2(.45,.62);p.x+=mod(floor(p.y),2.)*.5;id=floor(p);f=fract(p);}
    float m=min(min(f.x,1.-f.x)*1.4,min(f.y,1.-f.y));float jw=.02+.03*n2;float jn=smoothstep(jw*.4,jw+.03,m);float hv=h21(id);vec3 st=mix(vec3(.30,.265,.225),vec3(.46,.405,.335),hv*.7+n*.3);st*=.62+.62*n3*.6+.35*n2;st=mix(st,vec3(.22,.24,.21),smoothstep(.5,.75,n)*.5);float sunk=step(.90,h21(id+7.7));st*=1.-.35*sunk;vec3 jc=mix(vec3(.10,.085,.06),grass*.9,smoothstep(.42,.6,n+n2*.2-.05));st=mix(jc,st,jn);
    float g=inl*smoothstep(.34,.48,n2+hv*.18);float cr=0.;if(uCrack>0.){vec2 v=voro(vec3(W.x*.16,W.y*.1,W.z*.16)+fbm2(W*.5)*.8);float lm=.016*smoothstep(.44,.6,vn(W*.07+3.))*smoothstep(80.,24.,length(vViewPosition));cr=smoothstep(lm,lm*.3,v.y)*step(.002,lm);}
    float pul=.72+.28*sin(uTime*.9+W.x*.3);st=mix(st,vec3(.86,.55,.2),max(g*.85,cr));me=max(g*.9,cr)*pv;ro=mix(mix(.93,.70+.2*n3,jn),.34,max(g,cr)*pv);emi+=vec3(1.,.55,.16)*cr*pv*(.8*pul+uWorldPulse*3.);col=mix(col,st,pv);gh=mix(gh,jn*3.2+hv*1.2-sunk*1.5+n3*1.1+g*.8,pv);}
   col=mix(col,rock,smoothstep(.78,.60,gn.y+(n2-.5)*.18)*(1.-pv));hgt+=gh;`,
  glowglass: `vec3 vd=normalize(vViewPosition);float fz=pow(1.-abs(dot(normal,vd)),2.);emi+=uTrim*uGlow*(.35+1.3*fz+.5*vn(vWP*3.+uTime*.4));`,
};
/** wind-driven, light-transmitting vegetation and torn cloth. mode: 0 leaves, 1 grass, 2 banner */
export function foliage(o: { map?: THREE.Texture; a: string; b: string; mode: number; amp?: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: o.map ?? null, alphaTest: o.map ? .45 : 0, side: THREE.DoubleSide, roughness: .8, color: '#fff' }); m.envMapIntensity = .75; const u = { uA: { value: new THREE.Color(o.a) }, uB: { value: new THREE.Color(o.b) }, uAmp: { value: o.amp ?? 1 } }; m.userData.u = u;
  m.onBeforeCompile = sh => { bindGlobals(sh); Object.assign(sh.uniforms, u);
    const sway = `vec4 w4=modelMatrix*${o.mode < 2 ? 'instanceMatrix*' : ''}vec4(transformed,1.);vWP=w4.xyz;vH=position.y;float gust=sin(uTime*1.1+w4.x*.13+w4.z*.09)*.5+.5;float fl=sin(uTime*2.7+w4.x*1.3+w4.z*1.7+w4.y);
     ${o.mode === 0 ? 'transformed+=vec3(fl*.045,sin(uTime*3.3+w4.x*2.+w4.z)*.035,fl*.03)*(.6+gust)*uAmp;' : o.mode === 1 ? 'float hk=position.y*position.y;vec2 bend=uWind*(.25+.85*gust)*.55+vec2(fl,-fl)*.07;vec3 pd=w4.xyz-uPlayer;float pr=1.-smoothstep(.2,1.25,length(pd.xz));bend+=normalize(pd.xz+1e-3)*pr*1.5;transformed.xz+=bend*hk;transformed.y-=dot(bend,bend)*hk*.35;' : 'float hk=1.-uv.y;transformed.z+=sin(uTime*1.6+position.y*1.1+w4.x)*.28*hk*uAmp+gust*.3*hk;transformed.x+=sin(uTime*1.1+position.y*.7)*.09*hk;'}`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime,uAmp;uniform vec2 uWind;uniform vec3 uPlayer;varying vec3 vWP;varying float vH;varying vec2 vU;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvU=uv;${sway}`);
    if (o.mode === 1) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(vec3(normal.x*.3,1.,normal.z*.3));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uA,uB;varying vec3 vWP;varying float vH;varying vec2 vU;${NOISE}`).replace('#include <normal_fragment_begin>', o.mode === 1 ? 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;' : '#include <normal_fragment_begin>').replace('#include <emissivemap_fragment>', `{float n=vn(vWP*.35),n2=vn(vWP*2.1);vec3 col=mix(uA,uB,smoothstep(.25,.75,n*.7+n2*.3))*diffuseColor.rgb;vec3 vd=normalize(vViewPosition);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);float tr=pow(max(dot(-vd,L),0.),3.);
     ${o.mode === 1 ? 'col*=mix(.28,1.25,smoothstep(0.,.85,vH));tr*=smoothstep(.1,.9,vH);' : ''}${o.mode === 2 ? 'float ed=abs(vU.x-.5);float tn=vn(vec3(vU.x*9.,vU.y*3.,2.));if(vU.y<.12+.30*tn-(.5-ed)*.2)discard;float tm=smoothstep(.40,.41,ed)*smoothstep(.455,.445,ed);vec2 q=(vU-vec2(.5,.62))*vec2(2.,5.);float rr=length(q);float em=smoothstep(.05,.03,abs(rr-.55))+smoothstep(.04,.02,abs(q.x*q.y))*step(rr,.5)*step(.1,rr);col=mix(col*(.7+.5*n2),vec3(.62,.40,.14),clamp(tm+em,0.,1.)*smoothstep(.3,.5,n2+.15));' : ''}
     diffuseColor.rgb=col;totalEmissiveRadiance+=uSunCol*col*(tr*1.5+.10);}`); };
  m.customProgramCacheKey = () => 'fol' + o.mode + (o.map ? 'm' : ''); return m;
}
/** Factory for every lit material in the game. */
export function surface(o: SurfOpts, skinned = false): THREE.MeshStandardMaterial {
  const char = ['cloth', 'leather', 'metal', 'porcelain', 'mask', 'skin', 'hair', 'eye'].includes(o.kind);
  const m = new THREE.MeshStandardMaterial({ color: o.map ? '#ffffff' : o.color, roughness: o.rough ?? .8, metalness: o.metal ?? 0, map: o.map ?? null, side: o.side ?? (o.kind === 'cloth' || o.kind === 'hair' || o.kind === 'metal' ? THREE.DoubleSide : THREE.FrontSide) });
  m.envMapIntensity = o.kind === 'metal' ? 1.25 : .8;
  const u = { uTrim: { value: new THREE.Color(o.kind === 'eye' ? (o.irisColor ?? '#6b4a24') : (o.trim ?? '#d8a955')) }, uTrimW: { value: o.trimw ?? 0 }, uWear: { value: o.wear ?? 0 }, uCrack: { value: o.crack ?? 0 }, uGlow: { value: o.glow ?? 0 }, uGlowC: { value: new THREE.Color('#ffb45a') }, uTint2: { value: new THREE.Color(o.tint2 ?? '#8d7a62') }, uScale: { value: o.scale ?? 1 }, uMoss: { value: o.moss ?? 1 }, uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(1, .9, .75) }, uDissolve: { value: 0 }, uRim: { value: char ? .55 : 0 } };
  m.userData.u = u; const defs: any = (m as any).defines = { ...((m as any).defines ?? {}) }; if (o.pattern) defs['PAT_' + o.pattern.toUpperCase()] = 1; if (char) defs.IS_CHAR = 1; if (o.local) defs.LOCAL = 1;
  m.onBeforeCompile = sh => {
    bindGlobals(sh); Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
#ifdef IS_CHAR
attribute float trim;
#endif
varying float vTrim;varying vec3 vOP,vWP,vTan;varying vec2 vUv2;varying float vNz;varying vec3 vNl;${o.kind === 'ground' ? 'attribute vec3 gcol;varying vec3 vCol;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef IS_CHAR
vTrim=trim;
#else
vTrim=1.;
#endif
vOP=position;vUv2=uv;vNz=normal.z;vNl=normal;${o.kind === 'ground' ? 'vCol=gcol;' : ''}
vec4 wp_=vec4(transformed,1.);
#ifdef USE_INSTANCING
wp_=instanceMatrix*wp_;
#endif
vWP=(modelMatrix*wp_).xyz;
#ifdef IS_CHAR
vTan=normalMatrix*vec3(0.,-1.,0.);
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
#define USE_CUSTOM 1
varying float vTrim;varying vec3 vOP,vWP,vTan;varying vec2 vUv2;varying float vNz;varying vec3 vNl;${o.kind === 'ground' ? 'varying vec3 vCol;' : ''}
uniform vec3 uTrim,uGlowC,uTint2,uFlashC;uniform float uTrimW,uWear,uCrack,uGlow,uScale,uMoss,uFlash,uDissolve,uRim,uWorldPulse;
${NOISE}`).replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${BUMP}`)
      .replace('#include <emissivemap_fragment>', `
{vec3 col=diffuseColor.rgb,emi=vec3(0.);float ro=roughnessFactor,me=metalnessFactor,hgt=0.,ed_=1.;vec3 P=vOP;
${BODY[o.kind] ?? ''}
normal=bump(normal,hgt,${char ? '.0016' : '.012'});
diffuseColor.rgb=col;roughnessFactor=clamp(ro,.05,1.);metalnessFactor=clamp(me,0.,1.);totalEmissiveRadiance+=emi;
#ifdef IS_CHAR
{vec3 vd=normalize(vViewPosition);float fr=pow(1.-max(dot(normal,vd),0.),3.);vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);totalEmissiveRadiance+=uSunCol*fr*uRim*(.25+.75*max(dot(L,-vd)*.5+.5,0.))*(.15+col);
totalEmissiveRadiance+=uFlashC*uFlash*(.4+fr*2.);
if(uDissolve>0.){float dn=fbm(vOP*7.);if(dn<uDissolve)discard;totalEmissiveRadiance+=vec3(1.,.6,.2)*smoothstep(uDissolve+.07,uDissolve,dn)*5.;}}
#endif
}`);
  };
  m.customProgramCacheKey = () => o.kind + (o.pattern ?? '') + (skinned ? 's' : '') + (o.local ? 'l' : '') + (o.map ? 'm' : '');
  return m;
}
