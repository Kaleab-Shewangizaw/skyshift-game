import {
  CanvasTexture,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';

/**
 * Procedural grayscale-friendly apartment floor texture (512x256) so one
 * texture tints cleanly across all six block colors, plus a matching emissive
 * window map so windows glow warmly against dusk & night skies.
 */
export const createBlockTextures = (): {
  map: CanvasTexture;
  emissiveMap: CanvasTexture;
} => {
  const w = 512;
  const h = 256;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const g = colCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const eg = emCanvas.getContext('2d');

  if (g && eg) {
    // Base neutral light plaster wall (tints faithfully with material color)
    const wallGrad = g.createLinearGradient(0, 0, 0, h);
    wallGrad.addColorStop(0, '#ffffff');
    wallGrad.addColorStop(0.75, '#f0ece8');
    wallGrad.addColorStop(1, '#dcd5d0');
    g.fillStyle = wallGrad;
    g.fillRect(0, 0, w, h);

    // Subtle horizontal architectural panel lines
    g.strokeStyle = 'rgba(45, 33, 64, 0.14)';
    g.lineWidth = 3;
    for (const y of [44, 214]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }

    // Subtle vertical side border & top/bottom navy ink line for crisp illustration look
    g.strokeStyle = 'rgba(45, 33, 64, 0.42)';
    g.lineWidth = 8;
    g.strokeRect(4, 4, w - 8, h - 8);

    // Emissive base is black (walls don't self-emit, only windows do)
    eg.fillStyle = '#000000';
    eg.fillRect(0, 0, w, h);

    // Three evenly spaced rounded apartment windows
    const centers = [0.2, 0.5, 0.8];
    const winW = 78;
    const winH = 104;
    const winY = 74;

    for (let i = 0; i < centers.length; i++) {
      const cx = w * centers[i]!;
      const wx = cx - winW / 2;

      // Window outer dark navy outline
      g.fillStyle = '#2d2140';
      roundRect(g, wx - 8, winY - 8, winW + 16, winH + 22, 16);
      g.fill();

      // Cream window frame
      g.fillStyle = '#fff5df';
      roundRect(g, wx - 3, winY - 3, winW + 6, winH + 6, 12);
      g.fill();

      // Warm glowing glass
      const glassGrad = g.createLinearGradient(0, winY, 0, winY + winH);
      glassGrad.addColorStop(0, '#fff4b8');
      glassGrad.addColorStop(0.55, '#ffd770');
      glassGrad.addColorStop(1, '#ffb84d');
      g.fillStyle = glassGrad;
      roundRect(g, wx + 4, winY + 4, winW - 8, winH - 8, 8);
      g.fill();

      // Mullion crossbars
      g.fillStyle = '#2d2140';
      g.fillRect(cx - 2, winY + 4, 4, winH - 8);
      g.fillRect(wx + 4, winY + winH * 0.52, winW - 8, 4);

      // Diagonal glass shine
      g.fillStyle = 'rgba(255, 255, 255, 0.5)';
      g.beginPath();
      g.moveTo(wx + 10, winY + 10);
      g.lineTo(wx + 30, winY + 10);
      g.lineTo(wx + 12, winY + 44);
      g.lineTo(wx + 10, winY + 30);
      g.closePath();
      g.fill();

      // Window sill
      g.fillStyle = '#fff5df';
      roundRect(g, wx - 10, winY + winH + 2, winW + 20, 12, 5);
      g.fill();
      g.strokeStyle = '#2d2140';
      g.lineWidth = 4;
      g.stroke();

      // Emissive window glow
      eg.fillStyle = '#ffcf66';
      roundRect(eg, wx + 4, winY + 4, winW - 8, winH - 8, 8);
      eg.fill();
    }
  }

  const map = new CanvasTexture(colCanvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new CanvasTexture(emCanvas);
  emissiveMap.colorSpace = SRGBColorSpace;

  return { map, emissiveMap };
};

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

/** Crisp crane lattice texture with dark navy structural outline. */
export const createTrussTexture = (
  repeatX: number,
  repeatY = 1
): CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.strokeStyle = '#ffffff';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 56, 56);
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(4, 60);
    g.lineTo(60, 4);
    g.moveTo(4, 4);
    g.lineTo(60, 60);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.magFilter = NearestFilter;
  return t;
};

const roundRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
};
