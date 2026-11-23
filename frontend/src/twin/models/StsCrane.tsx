import * as THREE from "three";
import { merge } from "./MooringRig";

/* Ship-to-shore gantry crane after the red/white cranes at Gamman/Sinseondae
 * (reference photos, docs/docs/architecture/twin-photoreal-assets.md §6).
 * Local origin = quay deck at the crane centre line. Leg footprint must stay
 * x ±11, z −6 (seaside) / −36 (landside): Workers.tsx uses those legs as obstacles. */

type V = [number, number, number];

const box = (w: number, h: number, d: number, [x, y, z]: V) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Square member of width `w` from a to b. */
function strut(a: V, b: V, w: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const g = new THREE.BoxGeometry(w, w, va.distanceTo(vb));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), vb.clone().sub(va).normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

const LEG_X = [-11, 11];
const LEG_Z = [-6, -36];
const GIRDER_Y = 48;
const BOOM_TIP_Z = 52;
const BACKREACH_Z = -54;
const APEX: V = [0, 76, -28];

export interface CraneGeometry {
  red: THREE.BufferGeometry;
  white: THREE.BufferGeometry;
  steel: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  spreader: THREE.BufferGeometry;
}

let cache: CraneGeometry | null = null;

/** Shared crane geometry (built once, lives for the page). */
export function craneGeometry(): CraneGeometry {
  if (cache) return cache;
  const red: THREE.BufferGeometry[] = [];
  for (const x of LEG_X) {
    for (const z of LEG_Z) red.push(box(2.2, 46, 2.2, [x, 23, z])); // legs
    red.push(box(1.8, 2.2, 30, [x, 12, -21])); // sill beam (trucks pass below)
    red.push(box(2, 3, 32, [x, 46.5, -21])); // upper side beam
    red.push(strut([x, 13, -7], [x, 45, -35], 1.1)); // side-plane diagonal
    // A-frame struts up to the apex
    red.push(strut([x * 0.9, 49, -36], [APEX[0] + Math.sign(x) * 7, APEX[1], APEX[2]], 1.6));
    red.push(strut([x * 0.9, 49, -18], [APEX[0] + Math.sign(x) * 7, APEX[1], APEX[2]], 1.6));
  }
  for (const z of LEG_Z) red.push(box(24.4, 3, 2.6, [0, 46.5, z])); // portal beams
  red.push(box(15.5, 1.6, 1.6, APEX)); // apex tie
  for (const x of [-4.5, 4.5]) {
    const len = BOOM_TIP_Z - BACKREACH_Z;
    red.push(box(1.8, 3.2, len, [x, GIRDER_Y, (BOOM_TIP_Z + BACKREACH_Z) / 2])); // boom + girder
  }
  for (let z = BACKREACH_Z + 6; z < BOOM_TIP_Z; z += 12) red.push(box(9, 0.8, 0.8, [0, GIRDER_Y + 1.2, z])); // girder ties

  const steel: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    const top: V = [APEX[0] + sx * 7, APEX[1], APEX[2]];
    for (const z of [8, 30, BOOM_TIP_Z - 2]) steel.push(strut(top, [sx * 4.5, GIRDER_Y + 1.6, z], 0.6)); // forestays
    steel.push(strut(top, [sx * 4.5, GIRDER_Y + 1.6, BACKREACH_Z + 2], 0.6)); // backstay
  }
  // hoist ropes from the trolley to the spreader
  for (const x of [-4, 4]) for (const z of [17, 19]) steel.push(strut([x * 0.5, 45.5, z], [x, 27, z], 0.12));

  const white = [
    box(14, 8, 16, [0, 54, -44]), // machinery house
    box(7, 2.4, 7, [0, 46.2, 18]), // trolley
    box(3.6, 3.4, 4, [0, 43.2, 22]), // operator cab
  ];
  const dark = LEG_X.flatMap((x) => LEG_Z.map((z) => box(5, 1.6, 1.8, [x, 0.8, z]))); // gantry bogies
  const spreader = [box(12.2, 1, 2.6, [0, 26.5, 18])];

  cache = { red: merge(red), white: merge(white), steel: merge(steel), dark: merge(dark), spreader: merge(spreader) };
  return cache;
}

export const CRANE_LIGHTS = { boomTip: [0, GIRDER_Y + 2, BOOM_TIP_Z] as V, house: [0, 59, -44] as V, cab: [0, 43.2, 24.05] as V };

export function StsCrane() {
  const g = craneGeometry();
  return (
    <group>
      <mesh geometry={g.red}>
        <meshStandardMaterial color="#b9332b" roughness={0.6} metalness={0.3} />
      </mesh>
      <mesh geometry={g.white}>
        <meshStandardMaterial color="#e8e8e4" roughness={0.55} metalness={0.15} />
      </mesh>
      <mesh geometry={g.steel}>
        <meshStandardMaterial color="#8a9096" roughness={0.45} metalness={0.7} />
      </mesh>
      <mesh geometry={g.dark}>
        <meshStandardMaterial color="#2b2e33" roughness={0.7} metalness={0.4} />
      </mesh>
      <mesh geometry={g.spreader}>
        <meshStandardMaterial color="#d8a72a" roughness={0.6} metalness={0.3} />
      </mesh>
    </group>
  );
}
