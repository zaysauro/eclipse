import * as THREE from 'three'; import { MeshoptSimplifier } from 'meshoptimizer';
/** Reader for the container written by tools/build_characters.py */
export interface CharMeshDef { name: string; mat: string; n: number; geometry: THREE.BufferGeometry; morphNames: string[]; lod: THREE.BufferAttribute[] }
export interface ChainDef { bones: string[]; tip: [number, number, number]; kind: 'skirt' | 'cape' | 'mantle' | 'hair' | 'dangle' | 'sleeve' | 'veil' }
export interface CharDef {
  id: string; bones: { name: string; parent: number; pos: THREE.Vector3 }[]; meshes: CharMeshDef[]; tex: Blob; chains: ChainDef[];
  eye: number[]; height: number; mats: Record<string, any>; palm: { L: number; R: number }; texture?: THREE.Texture; /** how thick thigh and shin are with everything worn on them */ girth?: [number, number];
}
/** v: how the ground passes under the planted feet, metres per second at the reference leg length; c: contact of the left and right foot, two bytes a frame */
export interface ClipDef { name: string; t: number; n: number; q: Int16Array; h: Float32Array; v: number[]; c: Uint8Array }
export interface AnimSet { bones: string[]; fps: number; hip: number; clips: Record<string, ClipDef>; cons: Record<string, number[]> }
export interface CharacterLibrary { chars: Record<string, CharDef>; anim: AnimSet }

/** the same vertices, fewer triangles: for shadows and for figures across the court */
function lods(g: THREE.BufferGeometry, mat: string): THREE.BufferAttribute[] {
  const full = g.index!, out = [full]; if (full.count < 1500 || !MeshoptSimplifier.supported) return [full, full, full]; const src = new Uint32Array(full.array), P = g.attributes.position.array as Float32Array;
  for (const [k, e] of /hair|fur|lash/.test(mat) ? [[.55, .04], [.25, .15]] : [[.34, .012], [.11, .06]]) { const [ix] = MeshoptSimplifier.simplify(src, P, 3, Math.floor(full.count * k / 3) * 3, e); out.push(ix.length > 30 && ix.length < full.count ? new THREE.BufferAttribute(g.attributes.position.count < 65536 ? new Uint16Array(ix) : ix, 1) : out[out.length - 1]); } return out;
}
async function gunzip(u8: Uint8Array): Promise<ArrayBuffer> {
  const s = new Blob([u8 as any]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).arrayBuffer();
}
async function loadMotion(gz: Uint8Array): Promise<AnimSet> {
  const buf = await gunzip(gz), n = new DataView(buf).getUint32(0, true), d = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = (T: any, [o, len]: number[]) => new T(buf, 4 + n + o, len / T.BYTES_PER_ELEMENT), clips: Record<string, ClipDef> = {};
  for (const [k, a] of Object.entries<any>(d.clips)) clips[k] = { name: k, t: a.t, n: a.n, v: a.v, q: at(Int16Array, a.q), h: at(Float32Array, a.h), c: at(Uint8Array, a.c) }; return { bones: d.bones, fps: d.fps, hip: d.hip, clips, cons: d.cons };
}
export async function loadCharacters(gz: Uint8Array, motion: Uint8Array): Promise<CharacterLibrary> {
  await MeshoptSimplifier.ready; const buf = await gunzip(gz), n = new DataView(buf).getUint32(0, true), base = 4 + n;
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const view = (T: any, [o, len]: number[]) => new T(buf, base + o, len / T.BYTES_PER_ELEMENT);
  const bytes = new Uint8Array(buf, base);
  /** undo planes(): differences, low bytes then high bytes, one component after another */
  const p16 = (o: number, n: number, c: number) => { const r = new Uint16Array(n * c), hi = n * c; for (let k = 0; k < c; k++) { let v = 0; for (let i = 0; i < n; i++) { const q = o + k * n + i, z = bytes[q] | bytes[q + hi] << 8; v += z & 1 ? -((z + 1) >> 1) : z >> 1; r[i * c + k] = v; } } return r; }, p8 = (o: number, n: number, c: number) => { const r = new Uint8Array(n * c); for (let k = 0; k < c; k++) { let v = 0; for (let i = 0; i < n; i++) { v += bytes[o + k * n + i]; r[i * c + k] = v; } } return r; };
  const chars: Record<string, CharDef> = {};
  for (const [id, c] of Object.entries<any>(doc.chars)) {
    const idx = new Map<string, number>(); c.bones.forEach((b: any, i: number) => idx.set(b[0], i));
    const byMat = new Map<string, any[]>();
    for (const m of c.meshes) { const k = m.morph ? m.mat + '#' + m.name : m.mat; (byMat.get(k) ?? byMat.set(k, []).get(k)!).push(m); }
    const meshes: CharMeshDef[] = [];
    for (const group of byMat.values()) {
      const N = group.reduce((a, m) => a + m.n, 0), NI = group.reduce((a, m) => a + m.nt, 0);
      const P = new Float32Array(N * 3), NO = new Int8Array(N * 4), UV = new Float32Array(N * 2), TR = new Float32Array(N), SI = new Uint8Array(N * 4), SW = new Uint8Array(N * 4), AX = new Uint8Array(N * 2);
      const IX = N < 65536 ? new Uint16Array(NI) : new Uint32Array(NI); let o = 0, oi = 0;
      for (const m of group) {
        const p = p16(m.pos[0], m.n, 3), no = p8(m.nor[0], m.n, 3), uv = p16(m.uv[0], m.n, 2), tr = p16(m.trim[0], m.n, 1);
        for (let i = 0; i < m.n; i++) for (let k = 0; k < 3; k++) { P[(o + i) * 3 + k] = m.lo[k] + p[i * 3 + k] / 16383 * m.sc[k]; NO[(o + i) * 4 + k] = no[i * 3 + k]; }
        for (let i = 0; i < m.n; i++) { UV[(o + i) * 2] = m.ul[0] + uv[i * 2] / 16383 * m.us[0]; UV[(o + i) * 2 + 1] = m.ul[1] + uv[i * 2 + 1] / 16383 * m.us[1]; TR[o + i] = tr[i] / 8191; } SI.set(p8(m.si[0], m.n, 4), o * 4); SW.set(p8(m.sw[0], m.n, 4), o * 4); AX.set(p8(m.ax[0], m.n, 2), o * 2);
        const ix = p16(m.idx[0], m.nt / 3, 3); for (let i = 0; i < ix.length; i++) IX[oi + i] = ix[i] + o; oi += ix.length; o += m.n;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(NO, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
      g.setAttribute('ax', new THREE.BufferAttribute(AX, 2, true)); g.setAttribute('trim', new THREE.BufferAttribute(TR, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4, true));
      g.setIndex(new THREE.BufferAttribute(IX, 1)); const names: string[] = [];
      if (group[0].morph) {
        g.morphTargetsRelative = true; g.morphAttributes.position = Object.entries<any>(group[0].morph).map(([k, a]) => {
          names.push(k); const s = view(Int16Array, a), f = new Float32Array(s.length); for (let i = 0; i < s.length; i++) f[i] = s[i] / 32767 * .04; return new THREE.BufferAttribute(f, 3);
        });
      }
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.2); g.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -1, -2), new THREE.Vector3(2, 3, 2));
      meshes.push({ name: group[0].name, mat: group[0].mat, n: N, geometry: g, morphNames: names, lod: lods(g, group[0].mat) });
    }
    chars[id] = { id, bones: c.bones.map((b: any) => ({ name: b[0], parent: b[1] ? idx.get(b[1])! : -1, pos: new THREE.Vector3(...b[2] as [number, number, number]) })), meshes,
      tex: new Blob([view(Uint8Array, c.tex)], { type: 'image/jpeg' }), chains: c.chains, eye: c.eye, height: c.height, mats: c.mats, palm: c.palm };
  }
  await Promise.all(Object.values(chars).map(async c => {
    const bmp = await createImageBitmap(c.tex, { imageOrientation: 'flipY' }); const t = new THREE.Texture(bmp as any); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; c.texture = t;
  }));
  return { chars, anim: await loadMotion(motion) };
}
