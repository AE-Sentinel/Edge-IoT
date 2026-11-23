import { Suspense, useMemo } from "react";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { QUAY_DEPTH, QUAY_TOP } from "../layout";

/* Apron deck + quay wall face with Poly Haven CC0 PBR concrete
 * (concrete_floor_worn_001, concrete_wall_008; see public/twin/credits.html).
 * The apron box in PortScene stops 0.3 m below/behind these planes to avoid z-fighting. */

const TEX = `${import.meta.env.BASE_URL}twin/tex/`;
const TILE_DECK = 8; // m per texture repeat
const TILE_WALL = 6;

function tiled(t: THREE.Texture, rx: number, ry: number) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  t.needsUpdate = true;
}

function Textured({ cx, width, tint }: { cx: number; width: number; tint: THREE.Color }) {
  const [deckMap, deckNormal, deckRough, wallMap, wallNormal] = useTexture([
    `${TEX}concrete_floor_diff.jpg`,
    `${TEX}concrete_floor_nor_gl.jpg`,
    `${TEX}concrete_floor_rough.jpg`,
    `${TEX}concrete_wall_diff.jpg`,
    `${TEX}concrete_wall_nor_gl.jpg`,
  ]);
  useMemo(() => {
    deckMap.colorSpace = wallMap.colorSpace = THREE.SRGBColorSpace;
    [deckMap, deckNormal, deckRough].forEach((t) => tiled(t, width / TILE_DECK, QUAY_DEPTH / TILE_DECK));
    [wallMap, wallNormal].forEach((t) => tiled(t, width / TILE_WALL, 1));
  }, [deckMap, deckNormal, deckRough, wallMap, wallNormal, width]);

  return (
    <group>
      <mesh position={[cx, QUAY_TOP, -QUAY_DEPTH / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, QUAY_DEPTH]} />
        <meshStandardMaterial color={tint} map={deckMap} normalMap={deckNormal} roughnessMap={deckRough} />
      </mesh>
      <mesh position={[cx, 0, 0]}>
        <planeGeometry args={[width, 2 * QUAY_TOP]} />
        <meshStandardMaterial color={tint} map={wallMap} normalMap={wallNormal} roughness={0.9} />
      </mesh>
    </group>
  );
}

function Plain({ cx, width, color }: { cx: number; width: number; color: THREE.Color }) {
  return (
    <group>
      <mesh position={[cx, QUAY_TOP, -QUAY_DEPTH / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, QUAY_DEPTH]} />
        <meshStandardMaterial color={color} roughness={0.95} />
      </mesh>
      <mesh position={[cx, 0, 0]}>
        <planeGeometry args={[width, 2 * QUAY_TOP]} />
        <meshStandardMaterial color={color} roughness={0.95} />
      </mesh>
    </group>
  );
}

/** Deck and wall surfaces; plain colour until the textures arrive. */
export function QuaySurface({
  cx,
  width,
  day,
  plainColor,
}: {
  cx: number;
  width: number;
  day: number;
  plainColor: THREE.Color;
}) {
  const tint = useMemo(() => new THREE.Color("#5a6370").lerp(new THREE.Color("#e6e9ec"), day), [day]);
  return (
    <Suspense fallback={<Plain cx={cx} width={width} color={plainColor} />}>
      <Textured cx={cx} width={width} tint={tint} />
    </Suspense>
  );
}
