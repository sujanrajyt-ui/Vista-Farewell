// The ten things hidden in Hidden in Paris: where they sit and the hint shown on /hidden.
// Kept apart from the 3D code so the page with the list and leaderboard stays light.
export type World = 'street' | 'hall';
export type V3 = [number, number, number];

// Scales are game sizes, not real ones: from 10-20 m away a real cup is 2-3 pixels.
export const HIDDEN: { key: string; label: string; hint: string; world: World; pos: V3; rot?: V3; scale?: number }[] = [
  // the street, seen from the invitation table (each spot checked for a clear line of sight)
  { key: 'cassette', label: 'cassette tape', hint: 'The Last Rewind, right where your invitation waits.', world: 'street', pos: [0.2, 1.05, 6.05], rot: [-Math.PI / 2, 0, 0.5] },
  { key: 'rose', label: 'red rose', hint: 'Dropped just beside the red carpet.', world: 'street', pos: [-2.4, 0.2, -1.5], rot: [0, 0.9, Math.PI / 2], scale: 2 },
  { key: 'croissant', label: 'croissant', hint: 'Breakfast, dropped on the cobbles right of the carpet.', world: 'street', pos: [2.6, 0.2, -7], rot: [0, 0.6, 0], scale: 2.6 },
  { key: 'beret', label: 'beret', hint: 'A very Parisian hat, on the pavement past the poster column.', world: 'street', pos: [-4.4, 0.27, -13], rot: [0.1, 0, 0.05], scale: 2.4 },
  { key: 'plane', label: 'paper plane', hint: 'A paper plane got stuck up high by a lamp.', world: 'street', pos: [-4.5, 4.05, -5], rot: [0, 0.9, 0.2], scale: 2.6 },
  // the vestibule, seen from the entrance: up on the stairs, the lamps and the landing, clear of the room buttons
  { key: 'chai', label: 'cup of canteen chai', hint: 'Canteen chai, left on the grand staircase.', world: 'hall', pos: [1.9, 3.02, -10], rot: [0, 0.4, 0], scale: 3 },
  { key: 'cap', label: 'graduation cap', hint: 'Someone threw their cap onto a lamp at the foot of the stairs.', world: 'hall', pos: [-3.35, 2.47, -4.5], rot: [0, 0.5, 0.15], scale: 2.4 },
  { key: 'idcard', label: 'college ID card', hint: 'A college ID, dropped on the staircase.', world: 'hall', pos: [-1.9, 2.52, -8.5], rot: [-0.45, 0.2, 0.3], scale: 2.6 },
  { key: 'mask', label: 'masquerade mask', hint: 'A masquerade mask, hung on a lamp by the stairs.', world: 'hall', pos: [3.35, 2.42, -4.42], rot: [0, -0.3, 0.2], scale: 2.6 },
  { key: 'camera', label: 'camera', hint: 'Someone was taking photos from the landing.', world: 'hall', pos: [2.45, 4.32, -12.75], rot: [0, -0.4, 0], scale: 3 },
];
export const HIDDEN_TOTAL = HIDDEN.length;
