import * as THREE from "three";
import { merge } from "./MooringRig";

/* Background geometry for the North Port view (reference photos, docs §6):
 * - Busan Harbor Bridge: cable-stayed, 540 m main span, inverted-Y concrete
 *   pylons ≈190 m, deck ≈60 m above water, semi-fan stays in two planes
 * - forested hills behind the terminals (Hwangnyeongsan side) and Yeongdo
 *   (Bongnaesan) at the bridge's sea end, as noise-shaped heightfields */

type V = [number, number, number];

function strut(a: V, b: V, w: number, d = w): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const g = new THREE.BoxGeometry(w, d, va.distanceTo(vb));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), vb.clone().sub(va).normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

/* ────────────────────────── Busan Harbor Bridge ────────────────────────── */

export const BRIDGE = { pylonX: 270, deckY: 58, halfLength: 2300, pylonTopY: 192 } as const;

export interface BridgeGeometry {
  concrete: THREE.BufferGeometry; // pylons + piers
  deck: THREE.BufferGeometry;
  stays: THREE.BufferGeometry; // LineSegments positions
}

/** Bridge in local coords: x along the bridge, z across, y up (water = 0). */
export function bridgeGeometry(): BridgeGeometry {
  const { pylonX, deckY, halfLength, pylonTopY } = BRIDGE;
  const concrete: THREE.BufferGeometry[] = [];
  for (const px of [-pylonX, pylonX]) {
    for (const s of [-1, 1]) {
      concrete.push(strut([px, 0, s * 22], [px, deckY - 4, s * 15], 7, 6)); // lower legs splay out
      concrete.push(strut([px, deckY + 2, s * 15], [px, pylonTopY - 30, s * 2.6], 6, 5)); // upper legs converge
    }
    concrete.push(new THREE.BoxGeometry(7, 5, 36).translate(px, deckY - 3, 0)); // crossbeam under the deck
    concrete.push(new THREE.BoxGeometry(7, 32, 8).translate(px, pylonTopY - 16, 0)); // merged top shaft
  }
  for (let x = pylonX + 110; x < halfLength; x += 115) {
    for (const sx of [-1, 1]) concrete.push(new THREE.BoxGeometry(7, deckY - 2, 9).translate(sx * x, (deckY - 2) / 2, 0)); // approach piers
  }

  const deck = merge([
    new THREE.BoxGeometry(halfLength * 2, 4, 26).translate(0, deckY, 0),
    // edge barriers
    new THREE.BoxGeometry(halfLength * 2, 1.2, 0.6).translate(0, deckY + 2.6, 12.7),
    new THREE.BoxGeometry(halfLength * 2, 1.2, 0.6).translate(0, deckY + 2.6, -12.7),
  ]);

  // semi-fan stays: 12 per pylon side and plane, anchored on the top shaft
  const pts: number[] = [];
  for (const px of [-pylonX, pylonX]) {
    for (const dir of [-1, 1]) {
      for (let k = 0; k < 12; k++) {
        const ay = pylonTopY - 4 - k * 2.6;
        const dx = 40 + k * 19;
        for (const s of [-1, 1]) pts.push(px, ay, s * 1.8, px + dir * dx, deckY + 2, s * 12);
      }
    }
  }
  const stays = new THREE.BufferGeometry();
  stays.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return { concrete: merge(concrete), deck, stays };
}

/* ────────────────────────── terrain ────────────────────────────────────── */

const hash = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const fbm = (x: number, z: number) =>
  valueNoise(x, z) * 0.5 + valueNoise(x * 2.03, z * 2.03) * 0.25 + valueNoise(x * 4.1, z * 4.1) * 0.125;

export interface Peak {
  x: number;
  z: number;
  h: number;
  r: number; // gaussian sigma (m)
}

const FOREST_LOW = new THREE.Color("#3a5233");
const FOREST_HIGH = new THREE.Color("#58704a");
const ROCK = new THREE.Color("#7a7a6e");

/** Noise-shaped forested heightfield (vertex-coloured), world coords. */
export function terrainGeometry(
  bounds: { x0: number; x1: number; z0: number; z1: number },
  peaks: Peak[],
  base: number,
  seg = 6,
  fade = 450, // peaks fade to `base` within this distance of every edge (no cliff walls)
): THREE.BufferGeometry {
  const w = bounds.x1 - bounds.x0;
  const d = bounds.z1 - bounds.z0;
  const g = new THREE.PlaneGeometry(w, d, Math.round(w / (seg * 10)), Math.round(d / (seg * 10)));
  g.rotateX(-Math.PI / 2);
  g.translate((bounds.x0 + bounds.x1) / 2, 0, (bounds.z0 + bounds.z1) / 2);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const top = Math.max(...peaks.map((p) => p.h));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const n = fbm(x / 170, z / 170);
    const edge = Math.min(x - bounds.x0, bounds.x1 - x, z - bounds.z0, bounds.z1 - z);
    let rise = 0;
    for (const p of peaks) rise += p.h * Math.exp(-((x - p.x) ** 2 + (z - p.z) ** 2) / (2 * p.r * p.r));
    const y = (base + rise * THREE.MathUtils.smoothstep(edge, 0, fade)) * (0.72 + 0.56 * n);
    pos.setY(i, y);
    const t = THREE.MathUtils.clamp(y / top, 0, 1);
    c.copy(FOREST_LOW).lerp(FOREST_HIGH, t * 0.8 + (n - 0.45) * 0.6);
    if (n > 0.62 && t > 0.45) c.lerp(ROCK, (n - 0.62) * 2.2); // exposed rock on high ridges
    c.toArray(colors, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Hills behind the terminals and Yeongdo across the fairway (world coords). */
export const LAND_HILLS: Peak[] = [
  { x: -1900, z: -1500, h: 300, r: 420 },
  { x: -650, z: -1550, h: 420, r: 380 }, // Hwangnyeongsan side
  { x: 500, z: -1700, h: 330, r: 360 },
  { x: 1500, z: -1450, h: 280, r: 340 },
  { x: 2700, z: -1600, h: 240, r: 420 },
];
export const YEONGDO: Peak[] = [
  { x: 2350, z: 3550, h: 390, r: 330 }, // Bongnaesan
  { x: 2900, z: 3300, h: 220, r: 300 },
  { x: 1800, z: 3450, h: 160, r: 260 },
];
