import type { MapName } from './maps';

/** Fixed labels for the tactical map, in world metres. */
export const LANDMARKS: Record<MapName, { x: number; z: number; name: string }[]> = {
  rio: [
    { x: 21, z: 110, name: 'Bank' },
    { x: 23, z: 69, name: 'Police station' },
    { x: 1, z: 74, name: 'Checkpoint' },
    { x: -19.5, z: 85, name: 'Town square' },
    { x: -264, z: 190, name: 'Fort' },
    { x: -221, z: 178, name: 'Football pitch' },
    { x: -166, z: 178, name: 'Skate plaza' },
    { x: 155, z: 205, name: 'Fishing harbour' },
    { x: 213, z: 186.5, name: 'Lighthouse' },
    { x: 123, z: -55, name: 'Airport terminal' },
    { x: 118, z: 0, name: 'Control tower' },
    { x: 122, z: 44, name: 'Hangars' },
    { x: 132, z: 103, name: 'Air cargo' },
  ],
  sereno: [
    { x: 21, z: 76, name: 'Bank' },
    { x: 21, z: 120, name: 'Police station' },
    { x: 24, z: -31, name: 'Boss house' },
    { x: -2, z: -29.5, name: 'Football court' },
    { x: -53, z: -62, name: 'Forest chapel' },
    { x: 19, z: -160, name: 'Hunters’ camp' },
  ],
  laje: [],
};
