import { Suspense, useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { GLTFLoader } from "three-stdlib";
import { mix } from "../daylight";
import type { ShipDims, ShipKind } from "../layout";
import { ShipMarkings } from "./ShipMarkings";

/** Size every ship GLB is built at (`scripts/blender/ships.py` REF_*). shipDims() keeps these
 *  proportions for 109–290 m LOA, so the runtime scale is uniform in that range. */
const REF = { length: 200, deckY: 11, beam: 32 };
// hull paints seen at Sinseondae/Gamman berths: navy, maroon, black, light blue, green
const HULL_COLORS = ["#22324a", "#6e2420", "#1c1f24", "#6f9bb3", "#2f5a45"];
const PAINTED = new Set(["Hull", "Bulwark"]);
const KINDS: ShipKind[] = ["container", "bulk", "tanker", "generic"];
const base = `${import.meta.env.BASE_URL}twin/ships/`;
const url = (kind: ShipKind) => `${base}${kind}.glb`;
const bakeUrl = (kind: ShipKind) => `${base}${kind}_bake.webp`;
const DETAIL_URL = `${base}container_detail_nrm.webp`;
const withMeshopt = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder);
};

/* Bake atlas (ships.py): R = AO x grime multiplies the material colour (so the per-ship hull tint
 * still applies), G = rust and B = bare-steel wear are mixed in. RUST / WEAR match ships.py. */
const BAKE_FRAGMENT = /* glsl */ `
#ifdef USE_MAP
  vec4 bk = texture2D( map, vMapUv );
  vec3 c = diffuseColor.rgb * bk.r;
  c = mix( c, vec3( 0.33, 0.14, 0.05 ) * bk.r, bk.g );
  c = mix( c, vec3( 0.36, 0.35, 0.33 ) * bk.r, bk.b );
  diffuseColor.rgb = c;
#endif`;
// one function object for every ship material, so they share one shader program
const onBakeCompile = (sh: { fragmentShader: string }) => {
  sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", BAKE_FRAGMENT);
};

const NAV_GLOW: Record<string, string> = {
  NavLight_port: "#ff3a24",
  NavLight_stbd: "#3dff7a",
  NavLight_mast: "#fff2cf",
  NavLight_stern: "#fff2cf",
};
let glowTex: THREE.Texture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const el = document.createElement("canvas");
  el.width = el.height = 64;
  const c = el.getContext("2d")!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return (glowTex = new THREE.CanvasTexture(el));
}

/** One-time setup of a kind's shared GLB materials: bake atlas, container normal map, shadows. */
function prepareKind(scene: THREE.Object3D, atlas: THREE.Texture, detail: THREE.Texture) {
  if (scene.userData.prepared) return;
  scene.userData.prepared = true;
  for (const t of [atlas, detail]) {
    t.flipY = false; // glTF UV convention
    t.colorSpace = THREE.NoColorSpace; // masks, not colours
    t.anisotropy = 4;
    t.needsUpdate = true;
  }
  detail.channel = 1; // TEXCOORD_1
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mesh.geometry.attributes.uv) return; // radars / nav lights carry no bake UVs
    mat.map = atlas;
    mat.onBeforeCompile = onBakeCompile;
    if (mat.name.startsWith("Container") && mesh.geometry.attributes.uv1) {
      mat.normalMap = detail;
      mat.normalScale.set(0.9, 0.9);
    }
    mat.needsUpdate = true;
  });
}

export interface ShipGlbProps {
  dims: ShipDims;
  seed: number;
  /** daylight factor (0 = night, 1 = day) */
  day: number;
  /** painted on both bows and the stern; IMO number on the stern */
  vessel?: { name: string; imo?: string | null };
}

function Ship({ dims, seed, day, vessel }: ShipGlbProps) {
  const { scene } = useGLTF(url(dims.kind), false, false, withMeshopt);
  const [atlas, detail] = useTexture([bakeUrl(dims.kind), DETAIL_URL]);
  prepareKind(scene, atlas, detail);
  // Clone per ship; only the hull paint materials are copied, everything else stays shared.
  const { root, paint, radars, glows } = useMemo(() => {
    const root = scene.clone(true);
    const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const radars: THREE.Object3D[] = [];
    const glows: THREE.Sprite[] = [];
    root.traverse((o) => {
      if (o.name === "Radar_S" || o.name === "Radar_X") radars.push(o); // multi-material: children are Radar_S_1...
      const color = NAV_GLOW[o.name];
      if (color) {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTexture(),
            color,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        sprite.scale.set(6, 6, 1);
        o.add(sprite);
        glows.push(sprite);
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!PAINTED.has(mat.name)) return;
      if (!copies.has(mat)) {
        const copy = mat.clone();
        copy.onBeforeCompile = onBakeCompile; // clone() does not carry it over
        copies.set(mat, copy);
      }
      mesh.material = copies.get(mat)!;
    });
    return { root, paint: [...copies.values()], radars, glows };
  }, [scene]);
  useEffect(
    () => () => {
      paint.forEach((m) => m.dispose());
      glows.forEach((g) => g.material.dispose());
    },
    [paint, glows],
  );

  useEffect(() => {
    for (const m of paint) {
      m.color.set(HULL_COLORS[seed % HULL_COLORS.length]);
      // slight emissive lift so the dark hull reads against the night sea
      m.emissive.set("#182430");
      m.emissiveIntensity = mix(0.55, 0.1, day);
    }
    const night = 1 - day;
    for (const g of glows) {
      g.visible = night > 0.15;
      g.material.opacity = 0.9 * night;
    }
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mesh.isMesh || !m) return;
      // shared by all ships of this kind; they all see the same daylight
      if (m.name === "Window") {
        m.emissive.set("#ffd98a");
        m.emissiveIntensity = mix(1.1, 0.05, day);
      } else if (m.name.startsWith("Nav")) {
        m.emissive.copy(m.color);
        m.emissiveIntensity = mix(2.5, 0.15, day);
      }
    });
  }, [root, paint, glows, seed, day]);

  // S-band ~22 rpm, X-band ~28 rpm
  useFrame((_, dt) => radars.forEach((r, i) => (r.rotation.y += Math.min(dt, 0.1) * (i % 2 ? 2.9 : 2.3))));

  return (
    <group scale={[dims.length / REF.length, dims.deckY / REF.deckY, dims.beam / REF.beam]}>
      <primitive object={root} />
      {vessel && <ShipMarkings name={vessel.name} imo={vessel.imo} />}
    </group>
  );
}

/** Hull, superstructure and deck cargo from the per-kind Blender GLB, scaled to `dims`. */
export function ShipGlb(props: ShipGlbProps) {
  return (
    <Suspense fallback={null}>
      <Ship {...props} />
    </Suspense>
  );
}

for (const kind of KINDS) {
  useGLTF.preload(url(kind), false, false, withMeshopt);
  useTexture.preload(bakeUrl(kind));
}
useTexture.preload(DETAIL_URL);
