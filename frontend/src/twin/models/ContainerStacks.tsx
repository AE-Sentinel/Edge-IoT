import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { QUAY_TOP } from "../layout";

/* Yard stacks of individual ISO 668 units (1AA 40 ft, 1CC 20 ft), one InstancedMesh per size.
 * Walls and doors reuse the ships' corrugation/door normal map with the TEXCOORD_1 layout of
 * scripts/blender/ships.py; a small canvas atlas on TEXCOORD_0 adds corner posts, castings,
 * locking bars, hinges and grime on top of the per-instance paint colour. */

const DETAIL_URL = `${import.meta.env.BASE_URL}twin/ships/container_detail_nrm.webp`;
const DETAIL_TILE = 12.19; // normal map u = 1 spans a 40 ft side (ships.py DETAIL_TILE)
// normal map v bands with flipY = false, as the ship GLBs sample them: bottom → top of a face
const WALL: [number, number] = [0.98, 0.52];
const DOOR: [number, number] = [0.48, 0.02];

const L40 = 12.19;
const L20 = 6.06;
const H = 2.59;
const W = 2.44;
const PAIR_GAP = 0.07; // two 20 ft units fill one 40 ft slot
const SLOT = L40 + 0.4; // 40 ft slot pitch along a row
const ROW_PITCH = W + 0.3;
const ROWS = 6; // rows per yard block (one RTG span)
const BAYS = 10; // slots between truck cross lanes
const CROSS_LANE = 15;
// seaward face of each block; -54.7 keeps the workers' muster strip (Workers.tsx) clear, light masts stand at z = -130
const BLOCK_Z = [-54.7, -80, -105.3];
/** Instance cap for the whole yard. Whole rows are dropped from the landward end when a long quay exceeds it. */
const CONTAINER_BUDGET = 20000;

// muted shipping-line paints without liveries: rust red, oxide, navy, steel blue, teal, green, olive, grey, beige, orange
const PAINTS = [
  "#7f4034", "#6a3330", "#2e3f58", "#4d6578", "#41645f", "#44584a",
  "#66654a", "#6f7479", "#9c968a", "#96593a", "#583440", "#33495a",
];
const REEFER = "#dcdedb";
const TIER_WEIGHTS = [0.1, 0.2, 0.3, 0.25, 0.15]; // 1–5 high, mean 3.15

/** Deterministic PRNG (same as PortScene/City): the yard must not reshuffle between renders. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Unit {
  x: number;
  y: number;
  z: number;
  flip: boolean; // doors at +x instead of -x
  color: THREE.Color;
  long: boolean;
}

function yardUnits(xMin: number, xMax: number): { u40: Unit[]; u20: Unit[] } {
  const r = rng(1897);
  const tiers = () => {
    let p = r();
    for (let i = 0; i < TIER_WEIGHTS.length; i++) if ((p -= TIER_WEIGHTS[i]) < 0) return i + 1;
    return TIER_WEIGHTS.length;
  };
  const stack = (out: Unit[], x: number, z: number, flip: boolean, long: boolean) => {
    const n = tiers();
    for (let t = 0; t < n; t++) {
      const hex = r() < 0.1 ? REEFER : PAINTS[Math.floor(r() * PAINTS.length)];
      const color = new THREE.Color(hex).multiplyScalar(0.88 + r() * 0.18); // fade / weathering spread
      out.push({ x, y: QUAY_TOP + H / 2 + t * H, z, flip, color, long });
    }
  };
  const units: Unit[] = [];
  const split = () => ({ u40: units.filter((u) => u.long), u20: units.filter((u) => !u.long) });
  for (const z0 of BLOCK_Z) {
    const bays: { cx: number; long: boolean; flip: boolean }[] = [];
    for (let gx = xMin + 50; gx + SLOT <= xMax - 50; gx += BAYS * SLOT + CROSS_LANE)
      for (let b = 0; b < BAYS && gx + (b + 1) * SLOT <= xMax - 50; b++)
        bays.push({ cx: gx + b * SLOT + L40 / 2, long: r() < 0.65, flip: r() < 0.5 }); // one size per bay, as yard planning assigns it
    for (let row = 0; row < ROWS; row++) {
      const z = z0 - W / 2 - row * ROW_PITCH;
      const line: Unit[] = [];
      for (const bay of bays) {
        if (r() < 0.12) continue; // empty ground slot
        if (bay.long) stack(line, bay.cx, z, bay.flip, true);
        else for (const dx of [-1, 1]) stack(line, bay.cx + (dx * (L20 + PAIR_GAP)) / 2, z, bay.flip, false);
      }
      if (units.length + line.length > CONTAINER_BUDGET) return split(); // long quay: drop the remaining, farther rows
      units.push(...line);
    }
  }
  return split();
}

/* ── canvas atlas (TEXCOORD_0) ── */

type Rect = [number, number, number, number]; // canvas px: x, y, w, h
const AT_W = 512;
const AT_H = 256;
const ATLAS = {
  side40: [0, 0, 512, 96] as Rect,
  side20: [0, 96, 256, 96] as Rect,
  door: [256, 96, 128, 96] as Rect,
  end: [384, 96, 128, 96] as Rect,
  roof40: [0, 192, 512, 32] as Rect,
  roof20: [0, 224, 256, 32] as Rect,
};

function containerAtlas(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = AT_W;
  c.height = AT_H;
  const g = c.getContext("2d")!;
  const r = rng(4021);
  const box = (x: number, y: number, w: number, h: number, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
  };
  // one face, drawn in metres with y down from its top edge; corner posts, rails and castings on every face
  const face = ([x, y, w, h]: Rect, mw: number, mh: number, base: string, detail?: () => void) => {
    g.setTransform(w / mw, 0, 0, h / mh, x, y);
    box(0, 0, mw, mh, base);
    box(0, 0, mw, 0.16, "#c2c2c2");
    box(0, mh - 0.16, mw, 0.16, "#c2c2c2");
    box(0, 0, 0.14, mh, "#b4b4b4");
    box(mw - 0.14, 0, 0.14, mh, "#b4b4b4");
    detail?.();
    // rust runs from the top rail, dirt towards the bottom
    for (let i = 0; i < mw * 1.5; i++) box(r() * mw, 0.16, 0.03 + r() * 0.05, 0.2 + r() * mh * 0.6, `rgba(110,55,25,${0.05 + r() * 0.12})`);
    const grime = g.createLinearGradient(0, mh * 0.55, 0, mh);
    grime.addColorStop(0, "rgba(60,45,30,0)");
    grime.addColorStop(1, "rgba(60,45,30,0.3)");
    g.fillStyle = grime;
    g.fillRect(0, 0, mw, mh);
    for (const cx of [0, mw - 0.18]) for (const cy of [0, mh - 0.12]) box(cx, cy, 0.18, 0.12, "#3b3b3b"); // corner castings
  };
  face(ATLAS.side40, L40, H, "#e6e6e6");
  face(ATLAS.side20, L20, H, "#e6e6e6");
  face(ATLAS.end, W, H, "#e2e2e2");
  face(ATLAS.door, W, H, "#e2e2e2", () => {
    box(W / 2 - 0.02, 0.16, 0.04, H - 0.32, "#3a3a3a"); // gap between the leaves
    // locking bars at the normal map's bar positions, cam keepers and handles
    for (const u of [0.14, 0.36, 0.64, 0.86]) {
      box(u * W + 0.02, 0.12, 0.05, H - 0.24, "#7a7a7a"); // bar shadow, so the bars read at a distance
      box(u * W - 0.035, 0.12, 0.055, H - 0.24, "#fafafa");
      box(u * W - 0.03, 0.2, 0.06, 0.06, "#2f2f2f");
      box(u * W - 0.03, H - 0.26, 0.06, 0.06, "#2f2f2f");
      box(u * W + 0.03, H * 0.55, 0.05, 0.18, "#2f2f2f");
    }
    for (const hy of [0.35, 1.0, 1.6, 2.2]) {
      box(0.14, hy, 0.08, 0.12, "#2f2f2f"); // hinges
      box(W - 0.22, hy, 0.08, 0.12, "#2f2f2f");
    }
    box(W * 0.56, 0.5, 0.22, 0.14, "#d8d4c8"); // CSC safety plate
  });
  face(ATLAS.roof40, L40, W, "#d4d4d4");
  face(ATLAS.roof20, L20, W, "#d4d4d4");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Box with atlas UVs (uv) and metric normal-map UVs (uv1). BoxGeometry faces: +x, -x, +y, -y, +z, -z. */
function containerGeometry(length: number, side: Rect, roof: Rect): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(length, H, W);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const uv1 = new Float32Array(uv.count * 2);
  const faces: [Rect, number, [number, number]][] = [
    [ATLAS.end, W / DETAIL_TILE, WALL], // front end wall
    [ATLAS.door, 1, DOOR], // door end: the door band spans the full width
    [roof, length / DETAIL_TILE, WALL],
    [roof, length / DETAIL_TILE, WALL], // floor, never seen
    [side, length / DETAIL_TILE, WALL],
    [side, length / DETAIL_TILE, WALL],
  ];
  for (let i = 0; i < uv.count; i++) {
    const [[x, y, w, h], du, band] = faces[Math.floor(i / 4)];
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, (x + u * w) / AT_W, 1 - (y + (1 - v) * h) / AT_H); // CanvasTexture flipY: canvas top = v 1
    uv1[i * 2] = u * du;
    uv1[i * 2 + 1] = band[0] + v * (band[1] - band[0]);
  }
  g.setAttribute("uv1", new THREE.BufferAttribute(uv1, 2));
  return g;
}

function Instances({ geometry, material, units }: { geometry: THREE.BufferGeometry; material: THREE.Material; units: Unit[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const still = new THREE.Quaternion();
    const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    units.forEach((u, i) => {
      mesh.setMatrixAt(i, m.compose(p.set(u.x, u.y, u.z), u.flip ? turned : still, one));
      mesh.setColorAt(i, u.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere(); // frustum culling would otherwise keep the first layout's bounds
  }, [units]);
  return <instancedMesh ref={ref} args={[geometry, material, units.length]} />;
}

function Stacks({ xMin, xMax }: { xMin: number; xMax: number }) {
  const src = useTexture(DETAIL_URL);
  const units = useMemo(() => yardUnits(xMin, xMax), [xMin, xMax]);
  const parts = useMemo(() => {
    // clone: ShipGlb configures the shared cached texture for its own GLB channel
    const normalMap = src.clone();
    normalMap.flipY = false;
    normalMap.colorSpace = THREE.NoColorSpace;
    normalMap.channel = 1;
    normalMap.anisotropy = 4;
    normalMap.needsUpdate = true;
    const map = containerAtlas();
    return {
      normalMap,
      map,
      g40: containerGeometry(L40, ATLAS.side40, ATLAS.roof40),
      g20: containerGeometry(L20, ATLAS.side20, ATLAS.roof20),
      mat: new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.72 }),
    };
  }, [src]);
  useEffect(() => () => Object.values(parts).forEach((x) => x.dispose()), [parts]);
  return (
    <group>
      <Instances geometry={parts.g40} material={parts.mat} units={units.u40} />
      <Instances geometry={parts.g20} material={parts.mat} units={units.u20} />
    </group>
  );
}

/** Container yard behind the quay cranes, spanning the quay x-range minus 50 m at each end. */
export function ContainerStacks(props: { xMin: number; xMax: number }) {
  return (
    <Suspense fallback={null}>
      <Stacks {...props} />
    </Suspense>
  );
}
