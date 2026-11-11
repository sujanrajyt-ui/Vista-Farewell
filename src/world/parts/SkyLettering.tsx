// A word written in light, fixed in the night sky: big letters stacked one above the other down
// the strip of sky the street leaves open, for guests who look up above the tower.
// One plane with a painted glow, drawn additively. No lights, nothing per frame but a slow breath.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const CELL = 256; // canvas pixels per letter

function glowText(text: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = CELL * text.length;
  const x = c.getContext('2d')!;
  const paint = () => {
    x.clearRect(0, 0, c.width, c.height);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = '800 236px "Playfair Display", Georgia, serif';
    // a wide warm haze, a tighter golden glow, then the white-hot letters
    const layers: [string, number, string, number][] = [
      ['rgba(255,160,70,0.9)', 70, 'rgba(255,180,100,0.35)', 2],
      ['rgba(255,214,150,1)', 22, '#ffdca6', 1],
      ['rgba(255,214,150,1)', 6, '#fff8ea', 1],
    ];
    for (const [shadow, blur, fill, times] of layers) {
      x.shadowColor = shadow;
      x.shadowBlur = blur;
      x.fillStyle = fill;
      for (let k = 0; k < times; k++) [...text].forEach((ch, i) => x.fillText(ch, c.width / 2, CELL * (i + 0.5) + 10));
    }
    x.shadowBlur = 0;
  };
  paint();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  // the display face arrives after first paint: redraw in it
  document.fonts
    ?.load('800 236px "Playfair Display"')
    .then(() => {
      paint();
      t.needsUpdate = true;
    })
    .catch(() => {});
  return t;
}

/** Glowing lettering in the sky, read from top to bottom. `height` is the whole word's, in world
 * units; the plane turns to face `faces` (the viewer). */
export function SkyLettering({ text, position, height, faces }: { text: string; position: [number, number, number]; height: number; faces: [number, number, number] }) {
  const map = useMemo(() => glowText(text), [text]);
  const mesh = useRef<THREE.Mesh>(null!);
  const mat = useRef<THREE.MeshBasicMaterial>(null!);
  useEffect(() => {
    mesh.current.lookAt(...faces);
  }, [faces]);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    // it comes up slowly with the evening, then breathes
    mat.current.opacity = Math.min(1, t / 6) * (0.9 + Math.sin(t * 0.8) * 0.1);
  });
  return (
    <mesh ref={mesh} position={position} frustumCulled={false} raycast={() => null}>
      <planeGeometry args={[(height / text.length) * 2, height]} />
      <meshBasicMaterial ref={mat} map={map} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
    </mesh>
  );
}
