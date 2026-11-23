import { hullHalfBeamAt } from "../layout";

/* Hull surface of the ship GLBs in their reference frame (scripts/blender/ships.py: x = bow,
 * y = up, z = starboard, 200 m x 32 m x 11 m). Port of ships.py width(); kept in sync with it. */
export const HL = 100;
export const HB = 16;
export const D = 11;
const KEEL = -6;
const FULL = 5.5;
const STEM_RAKE = 10;
export const X_TRANSOM = -HL + 0.25 * 0.08 * HL;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const halfBeam = (x: number) => hullHalfBeamAt(x, 2 * HL, 2 * HB);
const stemX = (y: number) => HL - STEM_RAKE * clamp((FULL - y) / (FULL - KEEL), 0, 1);

/** Hull half-breadth at (x, y), reference metres. */
export function hullWidth(x: number, y: number): number {
  let w: number;
  if (x > 0.3 * HL) {
    const s = stemX(y);
    if (x >= s) return 0;
    w = halfBeam(0.3 * HL + ((x - 0.3 * HL) * (0.7 * HL)) / (s - 0.3 * HL));
  } else {
    w = halfBeam(x);
    if (x < -0.6 * HL) w *= 1 - 0.85 * smooth(-0.6 * HL, -0.96 * HL, x) * clamp((FULL - y) / (FULL - KEEL), 0, 1) ** 0.8;
  }
  const r = 2.5;
  if (y < KEEL + r) {
    const d = (KEEL + r - y) / r;
    w -= r * (1 - Math.sqrt(Math.max(0, 1 - d * d)));
  }
  return Math.max(w, 0);
}
