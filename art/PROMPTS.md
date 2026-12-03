# Outclimb art: Gemini prompts

Four images: the Gloop, the Brute, and the middle and far skyline. Pip, the
dropped pieces and everything else keep their current look.

How to use this:

1. In Gemini, **attach `src/client/assets/splash.jpg`** to every prompt as the style reference.
2. Paste the **style block** first, then the prompt for one image. One image per message.
3. Save the result as a PNG with the **exact filename** shown, into `art/raw/`.
4. Run `npm run art`, then `npm run play`. Anything not generated yet keeps its current look.

Rules that make the cutout work (regenerate if an image breaks one):

- Pure **white background**: no floor, no ground shadow, no scenery, no text, no frame, no watermark.
- A **thick dark navy outline** around every figure. The cutout follows that outline.
- In a pose sheet, the poses stand **in one row, left to right, with clear white space between them**, never touching.

## Style block (paste before every prompt)

```
Style: match the attached reference image. Bright flat vector cartoon for a
mobile game, like premium sticker art. Thick, smooth, dark navy outline
(#2d2140) around every shape. Two-tone toon shading: one flat base colour plus
one darker shade on the side away from a light at the upper left, and a small
soft highlight. Saturated, warm palette. Rounded, chunky, exaggerated shapes.
No realistic rendering, no 3D render look, no texture noise. Pure white
background (#ffffff), no ground, no cast shadow, no text, no border.
```

## `alien-gloop.png` and `alien-brute.png`

Ask for a **wide 16:9 image**. The alien climbs a wall that is **to its left**, so it faces left.

```
Character pose sheet: the same alien four times, in one row, left to right,
evenly spaced with clear white space between poses, all the same size. The
alien climbs a vertical wall just off the left edge of each pose (do not draw
the wall), so it faces left. Menacing but cartoony and fun, never gory.
The alien: <ALIEN>.
Poses, left to right:
1. Climbing, reaching up with its front limb.
2. Climbing, the other step (alternate limbs).
3. Lunging: springing up and to the left, mouth wide open, hungry.
4. Stunned: knocked back, dizzy spiral eyes, little stars around its head.
```

Replace `<ALIEN>` with:

- gloop: `the Gloop, a glossy lime-green slime blob with a drippy puddle base and slime dripping off it, three eyeballs on wobbly stalks, a wide mischievous grin with two little fangs, a coral tint along its bottom edge, two stubby gooey arms`
- brute: `the Brute, a hulking rock golem, slate-purple stone body with cracks and a few glowing orange cracks, two curved horns, enormous fists, heavy brow over glowing orange slit eyes, an underbite with two tusks`

## `alien-gloop.png` (version 2: the snail)

The Gloop doesn't climb hand over hand: it creeps up the wall like a snail.
This replaces the first Gloop sheet. Attach the old `art/raw/alien-gloop.png`
too, so Gemini keeps its face and colours. Ask for a **wide 16:9 image**.

```
Character pose sheet: the same creature four times, in one row, left to
right, evenly spaced with clear white space between poses, all the same size.
The creature: the Gloop from the attached sheet, redesigned as a giant slime
SNAIL climbing straight up a vertical wall. The wall is just off the left
edge of each pose (do not draw the wall). Its long, glossy lime-green slug
body is upright and pressed flat against that wall along its whole left
side: a wide wet foot with a coral-pink underside grips the wall. The head
is at the top: the same three eyeballs on wobbly stalks and the same wide
mischievous grin with two little fangs. A big spiral shell sits on its back,
bulging out to the right, away from the wall: coral and lavender swirl with a
navy outline. Slime drips off the bottom of the foot. Menacing but cute,
never gory.
Poses, left to right:
1. Creeping, stretched: body long and thin, head reaching up high.
2. Creeping, bunched: body short and thick, pulling its tail up under the
   shell, head lower.
3. Lunging: rearing its head off the wall up and to the left, mouth wide
   open, eye stalks straining forward.
4. Stunned: slumped, dizzy spiral eyes, little stars around its eye stalks.
```

## `skyline-far.png` and `skyline-mid.png`

Ask for a **very wide 4:1 (or 21:9) landscape image**. The game repeats each strip sideways behind the tower.

```
A very wide strip of city skyline, flat side view, every building standing on
the bottom edge of the image, nothing below them. <LAYER>. The left and right
edges must line up so the strip can repeat. Pure white sky.
```

- far: `Distant layer: flat dusty-lavender buildings (#8f7fd1), slightly hazy, few details: a couple of thin spires, a radio mast, a dome, only a few tiny lit windows. One or two small flying saucers hovering between the towers`
- mid: `Middle layer: chunky deep-indigo buildings (#4b3a8c) with water towers, rooftop AC units, antennas, fire escapes and a couple of neon signs, lots of small warm yellow lit windows in rows`
