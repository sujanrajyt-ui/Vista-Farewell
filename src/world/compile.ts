// Compile a scene's shaders without drawing it, and wait (capped) until the GPU says they are ready.
// three's own compileAsync gives up with an error when a material is replaced while it waits (a label
// redrawn once the web fonts arrive does exactly that), and then only the cap ends the wait. This one
// simply stops watching a material that has gone.
import type { Camera, Material, Object3D, Scene, WebGLRenderer } from 'three';

type ReadyProgram = { isReady?: () => boolean };

/** Wait (capped) until every material's program has finished compiling and linking. */
export async function waitReady(gl: WebGLRenderer, materials: Set<Material>, capMs: number) {
  // without parallel compiling, compile() already did all the work
  if (!gl.extensions.get('KHR_parallel_shader_compile')) return;
  const props = gl.properties as unknown as { get: (m: Material) => { currentProgram?: ReadyProgram } };
  const end = performance.now() + capMs;
  while (materials.size && performance.now() < end) {
    materials.forEach((m) => {
      const p = props.get(m).currentProgram;
      if (!p || !p.isReady || p.isReady()) materials.delete(m);
    });
    if (materials.size) await new Promise((r) => setTimeout(r, 16));
  }
}

export async function compileScene(gl: WebGLRenderer, scene: Scene | Object3D, camera: Camera, capMs: number) {
  const materials = gl.compile(scene as Scene, camera) as unknown as Set<Material>;
  await waitReady(gl, materials, capMs);
}

/**
 * Compile the shaders for a few objects of `scene`, lit and fogged exactly as `scene` will be, without
 * touching the rest. Used to build a room in small batches so the GPU keeps drawing in between.
 */
export function compileSome(gl: WebGLRenderer, objects: Object3D[], camera: Camera, scene: Scene) {
  const batch = {
    traverse: (fn: (o: Object3D) => void) => objects.forEach(fn),
    traverseVisible: () => {},
  } as unknown as Scene;
  return gl.compile(batch, camera, scene) as unknown as Set<Material>;
}
