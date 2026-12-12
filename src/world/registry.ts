// Lightweight registry shared by the shell and the canvas. It must not import
// three/r3f at runtime, so 2D mode never downloads the 3D engine.
import type { Camera, Scene, WebGLRenderer } from 'three';
import type { Location } from '../lib/store';

/** Renderer handles for the travel director (shader precompile) and dev diagnostics. */
export const gfx: { gl?: WebGLRenderer; scene?: Scene; camera?: Camera; budget?: (scene: Scene) => void } = {};

/** Rooms whose shaders were already built in the background (see Prewarm): arriving skips that step. */
export const prewarmed = new Set<string>();

/** Scenes are code-split; the travel director preloads the next one while the veil falls. */
export const sceneLoaders: Record<Location, () => Promise<{ default: React.ComponentType }>> = {
  street: () => import('./scenes/ParisStreet'),
  entrance: () => import('./scenes/GrandEntrance'),
  guestlist: () => import('./scenes/GrandEntrance'),
  // the Whisper Wall is a 2D wall opened from the vestibule's notice board
  whispers: () => import('./scenes/GrandEntrance'),
  ballroom: () => import('./scenes/Ballroom'),
  atelier: () => import('./scenes/Atelier'),
  jukebox: () => import('./scenes/MusicSalon'),
};
