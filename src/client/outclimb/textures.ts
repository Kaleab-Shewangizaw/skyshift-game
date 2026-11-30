import { CanvasTexture, SRGBColorSpace } from 'three';

/** Soft radial glow sprite texture for stars & sparks. */
export const createGlowSpriteTexture = (): CanvasTexture => {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,250,220,0.85)');
    grad.addColorStop(0.7, 'rgba(255,230,180,0.2)');
    grad.addColorStop(1, 'rgba(255,230,180,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
};
