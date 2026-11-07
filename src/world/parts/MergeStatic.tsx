// Draw-call reducer for static scenery.
// After its children mount, every plain (non-instanced, non-skinned) mesh inside
// is grouped by an equivalent-material signature and merged into one geometry
// per group. Originals are hidden, so React still owns them and unmounting stays
// safe. A Haussmann block goes from ~40 draw calls to ~6.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function signature(m: THREE.Material) {
  const a = m as any;
  return [
    m.type,
    a.color?.getHexString(),
    a.emissive?.getHexString(),
    a.emissiveIntensity,
    a.map?.uuid,
    a.roughnessMap?.uuid,
    a.normalMap?.uuid,
    a.emissiveMap?.uuid,
    a.alphaMap?.uuid,
    a.roughness,
    a.metalness,
    a.clearcoat,
    a.sheen,
    m.transparent,
    m.opacity,
    m.alphaTest,
    m.side,
    a.toneMapped,
    a.fog,
    a.wireframe,
  ].join('|');
}

export function MergeStatic({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const root = useRef<THREE.Group>(null!);
  useLayoutEffect(() => {
    if (!enabled) return;
    const g = root.current;
    g.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean; src: THREE.Mesh[] }>();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as any).isInstancedMesh || Array.isArray(m.material) || !m.visible) return;
      if (m.userData.noMerge || (m.material as any).isShaderMaterial) return;
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      // keep only the attributes every primitive shares
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) return;
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const key = signature(m.material as THREE.Material);
      const b = buckets.get(key) ?? { mat: m.material as THREE.Material, geos: [], cast: false, receive: false, src: [] };
      b.geos.push(geo);
      b.cast ||= m.castShadow;
      b.receive ||= m.receiveShadow;
      b.src.push(m);
      buckets.set(key, b);
    });
    const merged: THREE.Mesh[] = [];
    buckets.forEach((b) => {
      if (b.src.length < 2) {
        b.geos.forEach((x) => x.dispose());
        return;
      }
      const geo = mergeGeometries(b.geos, false);
      b.geos.forEach((x) => x.dispose());
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, b.mat);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      mesh.matrixAutoUpdate = false;
      mesh.userData.noMerge = true;
      b.src.forEach((s) => (s.visible = false));
      g.add(mesh);
      merged.push(mesh);
    });
    return () => {
      merged.forEach((m) => {
        g.remove(m);
        m.geometry.dispose();
      });
      buckets.forEach((b) => b.src.forEach((s) => (s.visible = true)));
    };
  }, [enabled]);
  return <group ref={root}>{children}</group>;
}
