// Builds the subreddit icon and banners in launch/ from the game's art.
// Run: node scripts/brand.cjs
const path = require('path');
const ROOT = path.join(__dirname, '..');
const sharp = require(path.join(ROOT, 'node_modules/sharp'));
const A = (f) => path.join(ROOT, 'src/client/assets', f);
const OUT = path.join(ROOT, 'launch');

const sky = (w, h) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6f6ae0"/><stop offset="0.55" stop-color="#c98bd0"/>
    <stop offset="1" stop-color="#ff9e7d"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  ${[
    [0.12, 0.25, 1],
    [0.7, 0.18, 1.3],
    [0.88, 0.45, 0.9],
    [0.32, 0.6, 0.8],
  ]
    .map(([x, y, s]) => {
      const cx = x * w,
        cy = y * h,
        r = h * 0.07 * s;
      return `<g fill="#fff" opacity="0.35"><ellipse cx="${cx}" cy="${cy}" rx="${r * 2.6}" ry="${r * 0.8}"/>
      <circle cx="${cx - r * 0.6}" cy="${cy - r * 0.5}" r="${r}"/><circle cx="${cx + r * 0.6}" cy="${cy - r * 0.7}" r="${r * 1.25}"/></g>`;
    })
    .join('')}
</svg>`);

const fit = async (f, opts) => sharp(f).resize(opts).png().toBuffer();
const tile = async (f, w, h, tint) => {
  const strip = await sharp(f).resize({ height: h }).png().toBuffer();
  const sw = (await sharp(strip).metadata()).width;
  const n = Math.ceil(w / sw);
  let img = sharp({
    create: {
      width: n * sw,
      height: h,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  }).composite(
    Array.from({ length: n }, (_, i) => ({
      input: strip,
      left: i * sw,
      top: 0,
    }))
  );
  let buf = await img.png().toBuffer();
  if (tint) buf = await sharp(buf).modulate(tint).png().toBuffer();
  return sharp(buf)
    .extract({ left: 0, top: 0, width: w, height: h })
    .png()
    .toBuffer();
};
const flip = async (buf) => sharp(buf).flop().png().toBuffer();

const banner = async (W, H, name, k = 1) => {
  const far = await tile(
    A('sprites/skyline-far-0.png'),
    W,
    Math.round(H * 0.55),
    { brightness: 1.05 }
  );
  const mid = await tile(
    A('sprites/skyline-mid-0.png'),
    W,
    Math.round(H * 0.5)
  );
  const logo = await fit(A('logo.png'), { height: Math.round(k * H * 0.62) });
  const lm = await sharp(logo).metadata();
  const pip = await fit(A('pip.png'), { height: Math.round(k * H * 0.62) });
  const pm = await sharp(pip).metadata();
  const gloop = await fit(A('sprites/alien-gloop-0.png'), {
    height: Math.round(k * H * 0.7),
  });
  const gm = await sharp(gloop).metadata();
  const brute = await flip(
    await fit(A('sprites/alien-brute-2.png'), {
      height: Math.round(k * H * 0.72),
    })
  );
  const bm = await sharp(brute).metadata();
  const swarm = await fit(A('alien-swarm.png'), {
    height: Math.round(k * H * 0.38),
  });
  const swm = await sharp(swarm).metadata();
  const cx = Math.round(W / 2);
  await sharp(sky(W, H))
    .composite([
      {
        input: far,
        left: 0,
        top: H - Math.round(H * 0.55) - Math.round(H * 0.06),
      },
      { input: mid, left: 0, top: H - Math.round(H * 0.5) + 2 },
      {
        input: swarm,
        left: Math.round(
          cx - lm.width / 2 - gm.width - H * 0.05 - swm.width * 0.75
        ),
        top: Math.round(H * 0.04),
      },
      {
        input: gloop,
        left: Math.round(cx - lm.width / 2 - gm.width - H * 0.05),
        top: H - gm.height,
      },
      {
        input: logo,
        left: Math.round(cx - lm.width / 2),
        top: Math.round(H * 0.14),
      },
      {
        input: pip,
        left: Math.round(cx + lm.width / 2 + H * 0.06),
        top: Math.round(H * 0.2),
      },
      {
        input: brute,
        left: Math.round(cx + lm.width / 2 + pm.width + H * 0.12),
        top: H - bm.height,
      },
    ])
    .png()
    .toFile(path.join(OUT, name));
};

const icon = async () => {
  const S = 512;
  const bg =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6f6ae0"/><stop offset="1" stop-color="#ff9e7d"/></linearGradient></defs>
    <rect width="${S}" height="${S}" fill="url(#g)"/>
    <circle cx="${S / 2}" cy="${S * 0.45}" r="${S * 0.36}" fill="#fff" opacity="0.18"/></svg>`);
  const city = await tile(
    A('sprites/skyline-mid-0.png'),
    S,
    Math.round(S * 0.34)
  );
  const pip = await fit(A('pip.png'), { height: Math.round(S * 0.7) });
  const pm = await sharp(pip).metadata();
  const gloop = await fit(A('sprites/alien-gloop-0.png'), {
    height: Math.round(S * 0.44),
  });
  const gm = await sharp(gloop).metadata();
  const big = await sharp(bg)
    .composite([
      { input: city, left: 0, top: S - Math.round(S * 0.34) },
      {
        input: gloop,
        left: Math.round(S * 0.13),
        top: S - gm.height - Math.round(S * 0.1),
      },
      {
        input: pip,
        left: Math.round((S - pm.width) / 2 + S * 0.1),
        top: Math.round(S * 0.12),
      },
    ])
    .png()
    .toBuffer();
  await sharp(big)
    .resize(256, 256)
    .png()
    .toFile(path.join(OUT, 'icon-256.png'));
  // The app's promotional icon (Devvit "Your assets"): the same, sharper.
  await sharp(big).png().toFile(path.join(OUT, 'promo-icon-512.png'));
};

/** The app's tile image (Devvit "Your assets"): 560x256. */
const tileImage = async () => {
  const W = 560;
  const H = 256;
  const city = await tile(A('sprites/skyline-mid-0.png'), W, 110);
  const logo = await fit(A('logo.png'), { width: 300 });
  const lm = await sharp(logo).metadata();
  const pip = await fit(A('pip.png'), { height: 150 });
  const gloop = await fit(A('sprites/alien-gloop-0.png'), { height: 150 });
  const gm = await sharp(gloop).metadata();
  await sharp(sky(W, H))
    .composite([
      { input: city, left: 0, top: H - 110 },
      { input: logo, left: 22, top: Math.round((H - lm.height) / 2) - 18 },
      { input: gloop, left: 330, top: H - gm.height },
      { input: pip, left: 395, top: 40 },
    ])
    .png()
    .toFile(path.join(OUT, 'tile-560x256.png'));
};

(async () => {
  await banner(1920, 384, 'banner-1920x384.png');
  await banner(1600, 480, 'banner-mobile-1600x480.png', 0.78);
  await icon();
  await tileImage();
  console.log('ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
