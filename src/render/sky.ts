import * as THREE from 'three';
import { G, NOISE, bindGlobals } from './materials';
export const SKY_FRAG = /* glsl */`
varying vec3 vDir;uniform vec3 uSunDir,uSunCol,uFogA,uFogB;uniform float uTime,uWorldPulse;uniform vec3 uZen,uMid;uniform float uStars;uniform float uOpen;
${NOISE}
void main(){vec3 d=normalize(vDir);float y=d.y;float s=dot(d,uSunDir);float ang=acos(clamp(s,-1.,1.));
 vec3 up=vec3(0.,1.,0.),R=normalize(cross(up,uSunDir)),U=cross(uSunDir,R);vec2 p=vec2(dot(d,R),dot(d,U));float th=atan(p.y,p.x);
 vec3 col=mix(uFogA,uMid,smoothstep(-.02,.28,y));col=mix(col,uZen,smoothstep(.18,.75,y));float gl=pow(max(s,0.),4.);col=mix(col,uFogB,gl*.75*smoothstep(.9,.0,y));col+=uSunCol*pow(max(s,0.),18.)*.16;
 /* painted cloud strata, dragged into a spiral around the stopped sun */
 vec3 q=d/(abs(y)+.22);float tw=.9*exp(-ang*1.6);float cs=cos(tw),sn=sin(tw);q.xz=mat2(cs,-sn,sn,cs)*q.xz;vec3 cp=vec3(q.x*1.3,q.z*1.3,uTime*.004);float w=fbm(cp*.8);float c=fbm(cp*vec3(1.,2.6,1.)+w*2.2);float c2=fbm(cp*vec3(2.2,5.,1.)+w*3.+9.);float cl=smoothstep(.42,.78,c*.75+c2*.35)*smoothstep(-.02,.12,y);
 float lit=clamp(fbm(cp*vec3(1.,2.6,1.)+w*2.2+vec3(uSunDir.x,uSunDir.z,0.)*.22)-c+.55,0.,1.);vec3 cc=mix(uZen*.55+uFogA*.35,mix(uFogB,vec3(1.,.93,.82),.35),smoothstep(.35,.75,lit)*(.35+.65*smoothstep(1.9,.1,ang)));col=mix(col,cc,cl*.82);
 /* stars where the noon is thin */
 {vec3 sp=d*170.;vec3 id=floor(sp);float h=h31(id);float st=smoothstep(.9975,1.,h)*smoothstep(.5,.1,length(fract(sp)-.5));col+=st*uStars*(1.-cl)*smoothstep(.15,.6,y)*(.6+.4*sin(uTime*2.+h*90.));}
 /* the eclipse */
 float r0=.105;float k=ang/r0;float ray=pow(fbm(vec3(th*2.2,uTime*.02,ang*2.)),1.5)*2.4;float ray2=pow(vn(vec3(th*9.,uTime*.05,1.)),3.);
 float str=pow(fbm(vec3(cos(th)*3.,sin(th)*3.,uTime*.015)),2.6)*7.;float cor=exp(-(k-1.)*3.2)*(.7+ray*1.2)+exp(-(k-1.)*(1.15-.5*min(str,1.)))*(.05+str*.55+ray2*.10);cor*=step(1.,k);col+=mix(vec3(1.,.93,.80),uSunCol,clamp((k-1.)*.6,0.,1.))*cor*1.5;
 float rim=exp(-abs(k-1.)*46.);col+=vec3(1.,.86,.62)*rim*4.5*(.6+.6*smoothstep(-.6,1.,sin(th-.8)));float bead=exp(-length(p-vec2(cos(.8),sin(.8))*r0)*90.);col+=vec3(1.,.95,.86)*bead*22.*(.8+uWorldPulse);
 float disc=smoothstep(1.005,.985,k);vec3 moon=vec3(.018,.016,.024)+vec3(.05,.035,.03)*fbm(vec3(p*36.,2.))*smoothstep(.2,1.,k)+vec3(.9,.45,.12)*uOpen*smoothstep(.02,.0,voro(vec3(p*34.,1.)).y);col=mix(col,moon,disc);
 gl_FragColor=vec4(max(col,0.),1.);}`;
export class Sky {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial;
  constructor() {
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: { uZen: { value: new THREE.Color('#27435a') }, uMid: { value: new THREE.Color('#7f9aa3') }, uStars: { value: 1 }, uOpen: { value: 0 } }, vertexShader: `varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`, fragmentShader: SKY_FRAG });
    bindGlobals(this.mat); this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 100;
  }
  envMap(r: THREE.WebGLRenderer): THREE.Texture { const s = new THREE.Scene(); const m = this.mat.clone(); bindGlobals(m); m.vertexShader = `varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`; const g = new THREE.Mesh(new THREE.IcosahedronGeometry(50, 4), m); s.add(g); const p = new THREE.PMREMGenerator(r); const rt = p.fromScene(s, .02, .1, 100); p.dispose(); return rt.texture; }
}
void G;
