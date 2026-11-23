import { Suspense, useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { GLTFLoader } from "three-stdlib";
import { mix } from "../daylight";
import type { ShipDims, ShipKind } from "../layout";

/** Size every ship GLB is built at (`scripts/blender/ships.py` REF_*). shipDims() keeps these
 *  proportions for 109–290 m LOA, so the runtime scale is uniform in that range. */
const REF = { length: 200, deckY: 11, beam: 32 };
// hull paints seen at Sinseondae/Gamman berths: navy, maroon, black, light blue, green
const HULL_COLORS = ["#22324a", "#6e2420", "#1c1f24", "#6f9bb3", "#2f5a45"];
const PAINTED = new Set(["Hull", "Bulwark"]);
const KINDS: ShipKind[] = ["container", "bulk", "tanker", "generic"];
const url = (kind: ShipKind) => `${import.meta.env.BASE_URL}twin/ships/${kind}.glb`;
const withMeshopt = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder);
};

export interface ShipGlbProps {
  dims: ShipDims;
  seed: number;
  /** daylight factor (0 = night, 1 = day) */
  day: number;
}

function Ship({ dims, seed, day }: ShipGlbProps) {
  const { scene } = useGLTF(url(dims.kind), false, false, withMeshopt);
  // Clone per ship; only the hull paint materials are copied, everything else stays shared.
  const { root, paint } = useMemo(() => {
    const root = scene.clone(true);
    const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!PAINTED.has(mat.name)) return;
      if (!copies.has(mat)) copies.set(mat, mat.clone());
      mesh.material = copies.get(mat)!;
    });
    return { root, paint: [...copies.values()] };
  }, [scene]);
  useEffect(() => () => paint.forEach((m) => m.dispose()), [paint]);

  useEffect(() => {
    for (const m of paint) {
      m.color.set(HULL_COLORS[seed % HULL_COLORS.length]);
      // slight emissive lift so the dark hull reads against the night sea
      m.emissive.set("#182430");
      m.emissiveIntensity = mix(0.55, 0.1, day);
    }
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mesh.isMesh || m?.name !== "Window") return;
      // shared by all ships of this kind; they all see the same daylight
      m.emissive.set("#ffd98a");
      m.emissiveIntensity = mix(1.1, 0.05, day);
    });
  }, [root, paint, seed, day]);

  return <primitive object={root} scale={[dims.length / REF.length, dims.deckY / REF.deckY, dims.beam / REF.beam]} />;
}

/** Hull, superstructure and deck cargo from the per-kind Blender GLB, scaled to `dims`. */
export function ShipGlb(props: ShipGlbProps) {
  return (
    <Suspense fallback={null}>
      <Ship {...props} />
    </Suspense>
  );
}

for (const kind of KINDS) useGLTF.preload(url(kind), false, false, withMeshopt);
