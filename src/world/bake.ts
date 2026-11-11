// Dev tool, never shipped: turns a mounted procedural group into one GLB, merged by material.
// Run from the browser console in dev on a page opened with ?bake:  await __bake('street')
// Then scripts/bake.sh compresses the result into public/models/baked/.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function signature(m: THREE.MeshStandardMaterial, hasColor: boolean) {
  return [m.type, m.color?.getHexString(), m.emissive?.getHexString(), m.emissiveIntensity, m.map?.uuid, m.emissiveMap?.uuid, m.alphaMap?.uuid, m.roughness, m.metalness, m.transparent, m.opacity, m.side, m.toneMapped, m.fog, hasColor].join('|');
}

/** Geometry in the root's space: non-indexed, position/normal/uv (and colour if instanced with it). */
function prepare(src: THREE.BufferGeometry, matrix: THREE.Matrix4, color?: THREE.Color) {
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.applyMatrix4(matrix);
  if (matrix.determinant() < 0) {
    // a mirrored object: baking the mirror into the vertices flips its triangles, so turn them back
    for (const name of ['position', 'normal', 'uv']) {
      const a = g.attributes[name] as THREE.BufferAttribute;
      const s = a.itemSize;
      const arr = a.array as Float32Array;
      for (let t = 0; t < n; t += 3)
        for (let c = 0; c < s; c++) {
          const tmp = arr[(t + 1) * s + c];
          arr[(t + 1) * s + c] = arr[(t + 2) * s + c];
          arr[(t + 2) * s + c] = tmp;
        }
    }
  }
  if (color) {
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(cols, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  return g;
}

export async function bakeRoot(name: string, root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, { mat: THREE.MeshStandardMaterial; geos: THREE.BufferGeometry[]; hasColor: boolean }>();
  const add = (mat: THREE.MeshStandardMaterial, geo: THREE.BufferGeometry, hasColor: boolean) => {
    const key = signature(mat, hasColor);
    const b = buckets.get(key) ?? { mat, geos: [], hasColor };
    b.geos.push(geo);
    buckets.set(key, b);
  };
  let skipped = 0;
  root.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(mat) || (mat as any).isShaderMaterial) {
      skipped++;
      return;
    }
    const world = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    if (mesh.isInstancedMesh) {
      const im = new THREE.Matrix4();
      const c = new THREE.Color();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, im);
        if (mesh.instanceColor) mesh.getColorAt(i, c);
        add(mat, prepare(mesh.geometry, new THREE.Matrix4().multiplyMatrices(world, im), mesh.instanceColor ? c : undefined), !!mesh.instanceColor);
      }
    } else add(mat, prepare(mesh.geometry, world), false);
  });

  const out = new THREE.Group();
  out.name = name;
  let tris = 0;
  buckets.forEach((b, key) => {
    const geo = mergeGeometries(b.geos, false)!;
    b.geos.forEach((g) => g.dispose());
    tris += geo.attributes.position.count / 3;
    // detail maps are dropped: the painted shader doesn't need them and they are the heaviest files
    const mat = b.mat.clone();
    mat.normalMap = null;
    mat.roughnessMap = null;
    mat.metalnessMap = null;
    mat.vertexColors = b.hasColor;
    const m = new THREE.Mesh(geo, mat);
    m.name = `${name}_${out.children.length}`;
    out.add(m);
    void key;
  });

  const glb = (await new GLTFExporter().parseAsync(out, { binary: true, maxTextureSize: 2048 })) as ArrayBuffer;
  const res = await fetch(`/__bake/${name}`, { method: 'POST', body: glb });
  return { name, meshes: out.children.length, tris: Math.round(tris), kb: Math.round(glb.byteLength / 1024), skipped, saved: res.ok };
}
