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

/** Building styles: wall colour and lit-window colour. */
export const BUILDING_LOOKS = [
  { wall: '#a2574a', window: '#ffe9a8' },
  { wall: '#8c8f96', window: '#d9f1ff' },
  { wall: '#4f6d8f', window: '#a8e6ff' },
  { wall: '#c2a36b', window: '#fff3c4' },
] as const;

export const STREET = '#5d6470';
