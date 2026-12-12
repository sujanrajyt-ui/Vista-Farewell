// Pre-built architecture. Buildings, walls, stairs and mouldings never change, so the phone
// should not construct them from code on every visit. They are baked ahead of time into
// compressed 3D files (public/models/baked/<name>/) and simply loaded.
//
// <Baked name="street"> ...procedural children... </Baked>
//   normal visit : loads the baked model, the children never run
//   ?bake (dev)  : runs the children so they can be exported (see scripts/bake.sh)
//   file missing : falls back to the children, so nothing can go blank
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { store } from '../../lib/store';
import { asset } from '../../lib/base';

export const BAKE_MODE = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('bake');

const loads = new Map<string, Promise<THREE.Group | null>>();
const finished = new Map<string, THREE.Group | null>();

/** True inside the background pre-build of the next room. That copy of the room must not use the
 *  shared model object: one object can only sit in one place, and when the guest walked in while the
 *  pre-build was running, removing the pre-build took the walls, stairs and ceiling out of the real
 *  room (the hall stood there with only its frames and lamps). It gets a clone instead, which shares
 *  the same geometry and materials, so its shaders and buffers are still the ones built for arrival. */
export const PrewarmCopy = createContext(false);

/** Fetch and parse a baked model once; shared by preloading and by the scene itself. */
export function loadBaked(name: string): Promise<THREE.Group | null> {
  if (BAKE_MODE) return Promise.resolve(null);
  let p = loads.get(name);
  if (!p) {
    p = new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(asset(`models/baked/${name}/${name}.gltf`))
      .then((gltf) => {
        const high = store.get().quality === 'high';
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.receiveShadow = true;
          m.castShadow = high;
          m.frustumCulled = false; // each mesh spans the whole room
        });
        gltf.scene.updateMatrixWorld(true);
        return gltf.scene;
      })
      .catch(() => null)
      .then((obj) => {
        finished.set(name, obj);
        return obj;
      });
    loads.set(name, p);
  }
  return p;
}

function BakedModel({ name, children }: { name: string; children: ReactNode }) {
  // already fetched: mount with the room's first render, so the walls never arrive after the furniture
  const [state, setState] = useState<{ obj: THREE.Group | null; done: boolean }>(() => ({ obj: finished.get(name) ?? null, done: finished.has(name) }));
  useEffect(() => {
    // always subscribe: the load can finish between this render and this effect
    let alive = true;
    loadBaked(name).then((obj) => alive && setState({ obj, done: true }));
    return () => {
      alive = false;
    };
  }, [name]);
  const copy = useContext(PrewarmCopy);
  const shown = useMemo(() => (state.obj && copy ? state.obj.clone() : state.obj), [state.obj, copy]);
  // `visible` is deliberate: a room switch can suspend React, which hides this object, and since the
  // model is reused between visits it would come back still hidden, leaving a room with no walls
  if (shown) return <primitive object={shown} visible />;
  return state.done ? <>{children}</> : null; // the file is missing: build it from code
}

/** Dev only: mounts the procedural version and registers it for export. */
function BakeSource({ name, children }: { name: string; children: ReactNode }) {
  const root = useRef<THREE.Group>(null!);
  useEffect(() => {
    const w = window as any;
    (w.__bakeRoots ??= {})[name] = root.current;
    w.__bake = async (n: string) => (await import('../bake')).bakeRoot(n, w.__bakeRoots[n]);
  }, [name]);
  return <group ref={root}>{children}</group>;
}

export function Baked({ name, children }: { name: string; children: ReactNode }) {
  return BAKE_MODE ? <BakeSource name={name}>{children}</BakeSource> : <BakedModel name={name}>{children}</BakedModel>;
}
