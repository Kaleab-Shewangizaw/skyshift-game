// Maths that must give bit-identical results in every JS engine (the server
// re-runs the sim). +, -, *, /, % and Math.round/abs/min/max are exact IEEE;
// Math.sin/cos are not guaranteed to be, so they're replaced here.

const HALF_PI = Math.PI / 2;

/** sin and cos from +, -, *, / only. Error < 1e-10. */
export const sincos = (a: number): [number, number] => {
  const k = Math.round(a / HALF_PI);
  const r = a - k * HALF_PI;
  const r2 = r * r;
  const s =
    r *
    (1 -
      (r2 / 6) *
        (1 - (r2 / 20) * (1 - (r2 / 42) * (1 - (r2 / 72) * (1 - r2 / 110)))));
  const c =
    1 -
    (r2 / 2) *
      (1 - (r2 / 12) * (1 - (r2 / 30) * (1 - (r2 / 56) * (1 - r2 / 90))));
  switch (((k % 4) + 4) % 4) {
    case 0:
      return [s, c];
    case 1:
      return [c, -s];
    case 2:
      return [-s, -c];
    default:
      return [-c, s];
  }
};

export const detSin = (a: number): number => sincos(a)[0];
