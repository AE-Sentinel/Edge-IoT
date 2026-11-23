import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

/* Busan city blocks behind the terminal: instanced boxes with CC0 facade textures
 * (ambientCG Facade018A desaturated, Facade002), world-space facade UVs and
 * night windows lit per floor. Assets: public/twin/city, built by
 * scripts/blender/city_assets.py. */

const BASE_Y = 2.5; // landmass slab top
const BRIDGE_X = 2100; // Harbor Bridge approach (HarborBridge group x in PortScene); keep clear

export type FacadeKind = "res" | "glass";

export interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot: number;
  tint: string;
  kind: FacadeKind;
}

const FACADE: Record<FacadeKind, { map: string; mask: string; tile: [number, number]; cells: [number, number]; rough: number; metal: number }> = {
  res: { map: "facade_res.jpg", mask: "facade_res_mask.png", tile: [18, 17.4], cells: [6, 6], rough: 0.85, metal: 0 }, // 2.9 m floors
  glass: { map: "facade_glass.jpg", mask: "facade_glass_mask.png", tile: [36, 36], cells: [16, 10], rough: 0.35, metal: 0.25 }, // 3.6 m floors
};

const RES_TINTS = ["#ffffff", "#f3eee4", "#e9e6df", "#e4e9ee", "#f1e6da", "#dfe3e0"];
const GLASS_TINTS = ["#d9e4ee", "#c9d6df", "#d8dfe2", "#cfdcd6"];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic city layout: 70 m × 78 m street grid from 345 m behind the quay edge. */
export function cityBuildings(): Building[] {
  const r = rng(20261124);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const out: Building[] = [];
  for (let gz = 0; gz < 9; gz++) {
    for (let gx = 0; gx < 78; gx++) {
      const x = -2730 + gx * 70 + (r() - 0.5) * 24;
      const z = -372 - gz * 78 + (r() - 0.5) * 24;
      const far = gz / 8; // towers and apartment slabs thicken away from the port
      const t = r();
      if (r() < 0.36 || Math.abs(x - BRIDGE_X) < 75) continue; // streets, plazas, bridge approach
      if (t < 0.07 + 0.06 * far) {
        out.push({ x, z, w: 32 + r() * 14, d: 28 + r() * 10, h: 120 + r() * 95, rot: (r() - 0.5) * 0.3, tint: pick(GLASS_TINTS), kind: "glass" });
      } else if (t < 0.42 + 0.22 * far) {
        out.push({ x, z, w: 46 + r() * 12, d: 15 + r() * 4, h: 55 + r() * 60, rot: (r() - 0.5) * 0.5, tint: pick(RES_TINTS), kind: "res" });
      } else {
        out.push({ x, z, w: 22 + r() * 22, d: 18 + r() * 18, h: 12 + r() * 26, rot: (r() - 0.5) * 0.2, tint: pick(RES_TINTS), kind: "res" });
      }
    }
  }
  return out;
}

const VERT_HEAD = /* glsl */ `
varying vec3 vFacadeP;
varying vec3 vFacadeN;
varying float vSeed;`;

const VERT_BODY = /* glsl */ `
vec4 fWP = vec4(transformed, 1.0);
vec3 fNrm = objectNormal;
#ifdef USE_INSTANCING
  fWP = instanceMatrix * fWP;
  fNrm = mat3(instanceMatrix) * fNrm;
#endif
vFacadeP = (modelMatrix * fWP).xyz;
vFacadeN = normalize(mat3(modelMatrix) * fNrm);
vSeed = float(gl_InstanceID);`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2D uFacadeMap;
uniform sampler2D uFacadeMask;
uniform vec2 uTile;
uniform vec2 uCells;
uniform vec3 uRoof;
uniform vec3 uWarm;
uniform float uNight;
varying vec3 vFacadeP;
varying vec3 vFacadeN;
varying float vSeed;
float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;

// Facade UV from world position: u along the wall (any yaw), v = height above the slab.
const FRAG_MAP = /* glsl */ `
vec3 fN = normalize(vFacadeN);
vec2 fUv = vec2(dot(vFacadeP.xz, vec2(-fN.z, fN.x)), vFacadeP.y - ${BASE_Y.toFixed(1)}) / uTile;
float fWall = 1.0 - step(0.5, abs(fN.y));
diffuseColor.rgb *= mix(uRoof, texture2D(uFacadeMap, fUv).rgb, fWall);`;

// Static per-floor occupancy and per-window hash: no time term, so no flicker.
const FRAG_EMISSIVE = /* glsl */ `
vec2 fCell = floor(fUv * uCells);
float fOcc = 0.04 + 0.42 * fHash(vec2(vSeed * 1.37, fCell.y)); // floors 4–46 % lit, mean 25 %
float fLit = step(fHash(fCell * 0.731 + vSeed * 3.17), fOcc);
float fWin = texture2D(uFacadeMask, fUv).r * fWall;
vec3 fTone = mix(uWarm, vec3(0.75, 0.85, 1.0) * uWarm.r, step(0.82, fHash(fCell + 19.3)));
totalEmissiveRadiance += fTone * fWin * fLit * uNight;`;

function facadeMaterial(kind: FacadeKind, map: THREE.Texture, mask: THREE.Texture) {
  const spec = FACADE[kind];
  const uniforms = {
    uFacadeMap: { value: map },
    uFacadeMask: { value: mask },
    uTile: { value: new THREE.Vector2(...spec.tile) },
    uCells: { value: new THREE.Vector2(...spec.cells) },
    uRoof: { value: new THREE.Color("#8b8f93") },
    uWarm: { value: new THREE.Color(1.0, 0.62, 0.3).multiplyScalar(0.65) },
    uNight: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: spec.rough, metalness: spec.metal });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>${VERT_HEAD}`)
      .replace("#include <project_vertex>", `#include <project_vertex>${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${FRAG_HEAD}`)
      .replace("#include <map_fragment>", FRAG_MAP)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>${FRAG_EMISSIVE}`);
  };
  mat.customProgramCacheKey = () => "twin-facade";
  return { mat, uniforms };
}

function useFacadeTextures() {
  const [tex, setTex] = useState<Record<string, THREE.Texture> | null>(null);
  useEffect(() => {
    const loader = new THREE.TextureLoader();
    const base = `${import.meta.env.BASE_URL}twin/city/`;
    const files = Object.values(FACADE).flatMap((f) => [f.map, f.mask]);
    let alive = true;
    const loaded: Record<string, THREE.Texture> = {};
    Promise.all(files.map((f) => loader.loadAsync(base + f))).then((ts) => {
      ts.forEach((t, i) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        if (files[i].endsWith(".jpg")) t.colorSpace = THREE.SRGBColorSpace;
        loaded[files[i]] = t;
      });
      if (alive) setTex(loaded);
    });
    return () => {
      alive = false;
      Object.values(loaded).forEach((t) => t.dispose());
    };
  }, []);
  return tex;
}

function FacadeBlocks({ kind, blocks, tex, day, night }: { kind: FacadeKind; blocks: Building[]; tex: Record<string, THREE.Texture>; day: number; night: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { mat, uniforms } = useMemo(() => facadeMaterial(kind, tex[FACADE[kind].map], tex[FACADE[kind].mask]), [kind, tex]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => {
    uniforms.uNight.value = night;
  }, [night, uniforms]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    const shade = 0.14 + 0.86 * day; // scene env light does not dim at night; walls must
    blocks.forEach((b, i) => {
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.rot);
      m.compose(new THREE.Vector3(b.x, BASE_Y + b.h / 2, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, col.set(b.tint).multiplyScalar(shade));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [blocks, day]);

  return (
    <instancedMesh ref={ref} args={[undefined, mat, blocks.length]}>
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}

/** Textured city blocks; windows light up from dusk, plus warm aviation lights on towers. */
export function City({ day }: { day: number }) {
  const tex = useFacadeTextures();
  const all = useMemo(cityBuildings, []);
  const byKind = useMemo(
    () => ({ res: all.filter((b) => b.kind === "res"), glass: all.filter((b) => b.kind === "glass") }),
    [all],
  );
  const night = THREE.MathUtils.clamp((0.65 - day) / 0.5, 0, 1);
  const beacons = useMemo(() => {
    const pts = all.filter((b) => b.h > 110).flatMap((b) => [b.x, BASE_Y + b.h + 2, b.z]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [all]);
  useEffect(() => () => beacons.dispose(), [beacons]);

  if (!tex) return null;
  return (
    <group>
      <FacadeBlocks kind="res" blocks={byKind.res} tex={tex} day={day} night={night} />
      <FacadeBlocks kind="glass" blocks={byKind.glass} tex={tex} day={day} night={night} />
      <points geometry={beacons} visible={night > 0.05}>
        <pointsMaterial color="#ffa060" size={7} sizeAttenuation transparent opacity={night} depthWrite={false} />
      </points>
    </group>
  );
}
