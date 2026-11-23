import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BOLLARD_Z, QUAY_TOP, type BollardSpot } from "../layout";
import { BOLLARD_EYE, padeyeGeometry } from "./MooringRig";

/* North Port quay fittings, shaped after CC reference photos
 * (docs/docs/architecture/twin-photoreal-assets.md):
 * - cast-steel tee bollard on a base plate, 4 anchor-bolt nuts into the concrete cope,
 *   with a shackle padeye on the seaward neck face (mooring chain: MooringRig.tsx)
 * - cell fender (rubber cylinder) behind a steel frontal panel with 4 UHMW-PE pads
 * - yellow safety line and steel corner armour along the quay edge
 * Real-world sizes (m); the hull side sits at z = 2.5, so the pad face stops at 2.24. */

function bollardGeometry(): THREE.BufferGeometry {
  const parts = [
    new THREE.BoxGeometry(1.15, 0.14, 1.15).translate(0, 0.07, 0), // base plate
    new THREE.CylinderGeometry(0.27, 0.33, 0.72, 20).translate(0, 0.5, 0), // neck
    new THREE.CapsuleGeometry(0.19, 0.78, 6, 16).rotateZ(Math.PI / 2).translate(0, 0.9, 0), // tee head
    new THREE.SphereGeometry(0.3, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(0, 0.95, 0),
  ];
  return merge(parts);
}

function nutsGeometry(): THREE.BufferGeometry {
  return merge(
    [-0.42, 0.42].flatMap((x) =>
      [-0.42, 0.42].map((z) => new THREE.CylinderGeometry(0.065, 0.065, 0.08, 6).translate(x, 0.18, z)),
    ),
  );
}

function padsGeometry(): THREE.BufferGeometry {
  return merge(
    [-0.62, 0.62].flatMap((x) =>
      [-0.62, 0.62].map((y) => new THREE.BoxGeometry(1.05, 1.05, 0.06).translate(x, y, 2.21)),
    ),
  );
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error("quay fixture geometry: attribute mismatch");
  parts.forEach((p) => p.dispose());
  return merged;
}

type V3 = [number, number, number];

function place(mesh: THREE.InstancedMesh | null, points: V3[]) {
  if (!mesh) return;
  const m = new THREE.Matrix4();
  points.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p[0], p[1], p[2])));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export function QuayFixtures({
  bollards,
  fenderXs,
  cx,
  width,
}: {
  bollards: BollardSpot[];
  fenderXs: number[];
  cx: number;
  width: number;
}) {
  const geo = useMemo(
    () => ({
      bollard: bollardGeometry(),
      nuts: nutsGeometry(),
      // shackle padeye welded to the seaward neck face (plate toward the neck)
      eye: padeyeGeometry(0.22, 0.1)
        .rotateY(Math.PI)
        .translate(...BOLLARD_EYE),
      cell: new THREE.CylinderGeometry(0.75, 0.75, 1.9, 20).rotateX(Math.PI / 2).translate(0, 0, 0.95),
      panel: new THREE.BoxGeometry(2.6, 2.6, 0.26).translate(0, 0, 2.05),
      pads: padsGeometry(),
    }),
    [],
  );
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);

  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const nutRef = useRef<THREE.InstancedMesh>(null);
  const eyeRef = useRef<THREE.InstancedMesh>(null);
  const cellRef = useRef<THREE.InstancedMesh>(null);
  const panelRef = useRef<THREE.InstancedMesh>(null);
  const padRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const posts = bollards.map((b): V3 => [b.x, QUAY_TOP, BOLLARD_Z]);
    place(bollardRef.current, posts);
    place(nutRef.current, posts);
    place(eyeRef.current, posts);
    const fenders = fenderXs.map((x): V3 => [x, 1.5, 0]);
    place(cellRef.current, fenders);
    place(panelRef.current, fenders);
    place(padRef.current, fenders);
  }, [bollards, fenderXs]);

  return (
    <group>
      <instancedMesh ref={bollardRef} args={[geo.bollard, undefined, bollards.length]}>
        <meshStandardMaterial color="#d6a41c" roughness={0.55} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={nutRef} args={[geo.nuts, undefined, bollards.length]}>
        <meshStandardMaterial color="#2a2c2f" roughness={0.45} metalness={0.7} />
      </instancedMesh>
      <instancedMesh ref={eyeRef} args={[geo.eye, undefined, bollards.length]}>
        <meshStandardMaterial color="#8d9196" roughness={0.4} metalness={0.8} />
      </instancedMesh>
      <instancedMesh ref={cellRef} args={[geo.cell, undefined, fenderXs.length]}>
        <meshStandardMaterial color="#111214" roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={panelRef} args={[geo.panel, undefined, fenderXs.length]}>
        <meshStandardMaterial color="#25282c" roughness={0.6} metalness={0.4} />
      </instancedMesh>
      <instancedMesh ref={padRef} args={[geo.pads, undefined, fenderXs.length]}>
        <meshStandardMaterial color="#d9d6cc" roughness={0.5} />
      </instancedMesh>
      {/* yellow safety line + steel corner armour on the cope edge */}
      <mesh position={[cx, QUAY_TOP + 0.012, -0.55]}>
        <boxGeometry args={[width, 0.02, 0.3]} />
        <meshStandardMaterial color="#d8b02a" roughness={0.7} />
      </mesh>
      <mesh position={[cx, QUAY_TOP - 0.06, -0.06]}>
        <boxGeometry args={[width, 0.13, 0.13]} />
        <meshStandardMaterial color="#34373b" roughness={0.5} metalness={0.6} />
      </mesh>
    </group>
  );
}
