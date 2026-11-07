import { useEffect, useMemo } from 'react';
import { Gramophone, Plaque } from '../parts/Furnishings';
import { Candle, Halo } from '../parts/Atmosphere';
import { damask, marble, walnut } from '../textures';
import { jukebox, useJukebox } from '../../lib/jukebox';
import { store } from '../../lib/store';
import { chime } from '../../lib/audio';

/** The Music Salon: a small salon with a gramophone on a walnut console. Its disc speeds up
 * briefly whenever a guest votes or requests a song (spinTick). */
export default function MusicSalon() {
  const spinTick = useJukebox((s) => s.spinTick);
  const wall = useMemo(() => {
    const t = damask('#2a1018').clone();
    t.repeat.set(3, 2);
    t.needsUpdate = true;
    return t;
  }, []);

  useEffect(() => {
    jukebox.load();
    return jukebox.watch();
  }, []);
  useEffect(() => {
    if (spinTick) chime(1.1);
  }, [spinTick]);

  return (
    <>
      <color attach="background" args={['#0b0708']} />
      <fog attach="fog" args={['#140b0d', 6, 20]} />
      <ambientLight intensity={0.1} color="#ffcaa0" />
      <hemisphereLight args={['#ffb27a', '#1a0508', 0.2]} />
      <spotLight position={[0, 4.6, 1.5]} target-position={[0, 1, 0]} angle={0.5} penumbra={0.9} intensity={36} distance={12} color="#ffcf9a" castShadow />

      {/* room */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[12, 12]} />
        <meshStandardMaterial map={marble('nero')} roughness={0.3} />
      </mesh>
      <mesh position={[0, 3, -3]} receiveShadow>
        <planeGeometry args={[12, 6]} />
        <meshStandardMaterial map={wall} roughness={0.85} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 6, 3, 0]} rotation={[0, -s * (Math.PI / 2), 0]}>
          <planeGeometry args={[8, 6]} />
          <meshStandardMaterial map={wall} roughness={0.85} />
        </mesh>
      ))}

      {/* console with the gramophone */}
      <group position={[0, 0, -1.5]}>
        <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.8, 1, 0.7]} />
          <meshStandardMaterial map={walnut()} color="#6a3d26" roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.02, 0]}>
          <boxGeometry args={[1.86, 0.04, 0.76]} />
          <meshStandardMaterial map={marble('ivory')} roughness={0.2} />
        </mesh>
        <group position={[0, 1.04, 0]} scale={1.6}>
          <Gramophone spin={1.6} />
        </group>
        <Candle position={[0.7, 1.06, 0.2]} height={0.2} intensity={2} />
        <Candle position={[-0.7, 1.06, 0.2]} height={0.14} intensity={1.4} />
      </group>

      <Halo position={[0, 2.6, -1.5]} scale={5} opacity={0.2} />
      <Plaque position={[0, 3.2, 1.5]} fr="The Music Salon" en="Requests & the queue" onSelect={() => store.set({ hoverLabel: null })} distanceFactor={7} />
    </>
  );
}
