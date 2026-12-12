// What graphics chip the browser draws with, read once. Most guests' laptops have Intel's built-in
// graphics (UHD / HD), which pay for every pixel: the 3D world runs there at a lower resolution
// from the first frame instead of lagging until the frame-rate monitor notices. A browser with no
// graphics chip at all (software rendering) can't run the 3D world smoothly, so it gets the 2D site.
let renderer: string | null | undefined;

export function gpuRenderer(): string | null {
  if (renderer !== undefined) return renderer;
  renderer = null;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '') || null;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    renderer = null;
  }
  return renderer;
}

/** Intel's built-in graphics (UHD / HD Graphics), not the stronger Iris / Arc. */
export function isBasicIntegrated(): boolean {
  const r = gpuRenderer() ?? '';
  return /Intel/i.test(r) && /(UHD|HD) Graphics/i.test(r) && !/Iris|Arc/i.test(r);
}

/** No graphics chip: the browser draws 3D on the processor. */
export function isSoftwareRenderer(): boolean {
  return /SwiftShader|llvmpipe|softpipe|Basic Render|Software/i.test(gpuRenderer() ?? '');
}
