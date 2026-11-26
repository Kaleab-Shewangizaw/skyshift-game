import type { Chaser } from '../../shared/outclimb/daily';

// Colours for each day's chaser and its sky.

type Look = {
  /** Main body colour. */
  body: string;
  /** Eyes / glow. */
  eye: string;
  sky: string;
  ground: string;
};

export const LOOKS: Record<Chaser, Look> = {
  gloop: { body: '#7bd64a', eye: '#ffffff', sky: '#a9dcef', ground: '#8bb174' },
  brute: { body: '#8a8178', eye: '#ffa62b', sky: '#ead8b8', ground: '#b5a27f' },
  swarm: { body: '#2d2440', eye: '#ff4d6d', sky: '#7f6fa8', ground: '#4f6b4a' },
  stalker: {
    body: '#1b1630',
    eye: '#e8f0ff',
    sky: '#9fb0d0',
    ground: '#6f8a73',
  },
};
