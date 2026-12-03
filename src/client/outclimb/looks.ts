import type { Chaser } from '../../shared/outclimb/daily';

// Colours: each alien, the sky while it's chasing, and the building styles.

type Look = {
  /** Main body colour. */
  body: string;
  /** Eyes / glow. */
  eye: string;
  /** Dawn over the city, tinted for each alien. */
  sky: string;
};

export const LOOKS: Record<Chaser, Look> = {
  gloop: { body: '#5fcf3a', eye: '#f6ffb0', sky: '#f3c9a1' },
  brute: { body: '#6e5a7d', eye: '#ff9a2b', sky: '#dcb6c2' },
  swarm: { body: '#c23fa0', eye: '#7cf7ff', sky: '#b4a5d8' },
  stalker: { body: '#16121f', eye: '#c8ff3c', sky: '#8e93b8' },
};

/**
 * Styles for the building under the tower, to match the key art: wall,
 * the darker ledge between floors, and lit and dark windows.
 */
export const BUILDING_LOOKS = [
  { wall: '#ff9e7a', ledge: '#e0705a', lit: '#ffd66b', dark: '#4b3f8f' },
  { wall: '#5fd0c0', ledge: '#3aa596', lit: '#fff0a8', dark: '#3d3478' },
  { wall: '#b9a4ff', ledge: '#8f78e0', lit: '#ffe08a', dark: '#3f3483' },
  { wall: '#ffc857', ledge: '#e09c2e', lit: '#fff4c2', dark: '#4b3f8f' },
] as const;

export const STREET = '#3a3270';

/** Street level (the roof the pile starts on is 0), metres. */
export const GROUND = -12;
