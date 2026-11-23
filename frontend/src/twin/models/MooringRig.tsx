import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LineStatus } from "../../lib/types";
import { effectiveRisk } from "../palette";

/* Mooring line hardware after the AE-Sentinel demo rig, at real scale (m):
 * hull padeye → shackle → braided rope → inline bar load cell (shackle each end)
 * → braided rope → shackle → padeye on the bollard neck. Bollards carrying a
 * sensor line also get piezo disc(s) on the neck, a red/black cable clipped
 * along the deck, a gateway junction box and a red rotating warning beacon. */

/** Bollard padeye eye centre, relative to the bollard base (seaward neck face). */
export const BOLLARD_EYE: [number, number, number] = [0, 0.5, 0.44];

export const ROPE_REAL_R = 0.045;
const SHACKLE = 0.3;
const CELL = 0.6;
const Z = new THREE.Vector3(0, 0, 1);

export const isSensorLine = (l: Pick<LineStatus, "sensorMode">) =>
  l.sensorMode === "DEVICE" || l.sensorMode === "VIRTUAL";

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error("mooring rig geometry: attribute mismatch");
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Point geometry `g` (modelled along +Z, centred at origin) along `dir` at `at`. */
function orient(g: THREE.BufferGeometry, at: THREE.Vector3, dir: THREE.Vector3): THREE.BufferGeometry {
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, dir.clone().normalize()));
  return g.translate(at.x, at.y, at.z);
}

/** D-shackle read as an elongated link + pin, 0.3 m long along +Z. */
function shackle(): THREE.BufferGeometry {
  return merge([
    new THREE.TorusGeometry(0.075, 0.02, 6, 14).rotateX(Math.PI / 2).scale(1, 1, 1.6),
    new THREE.CylinderGeometry(0.022, 0.022, 0.2, 8).rotateZ(Math.PI / 2).translate(0, 0, 0.12),
  ]);
}

/** Eye ring in the plane containing the plate normal (Z) and vertical. */
const eyeRing = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 6, 16).rotateY(Math.PI / 2);

/** Padeye eye + lug + square base plate (4 bolts); plate normal = −Z, eye at origin. */
export function padeyeGeometry(plate: number, standoff: number): THREE.BufferGeometry {
  const h = plate * 0.36;
  return merge([
    eyeRing(plate * 0.16, plate * 0.04),
    new THREE.BoxGeometry(plate * 0.12, plate * 0.24, standoff).translate(0, 0, standoff / 2 + plate * 0.1),
    new THREE.BoxGeometry(plate, plate, 0.03).translate(0, 0, standoff + plate * 0.1),
    ...[-h, h].flatMap((x) =>
      [-h, h].map((y) =>
        new THREE.CylinderGeometry(plate * 0.05, plate * 0.05, 0.03, 6)
          .rotateX(Math.PI / 2)
          .translate(x, y, standoff + plate * 0.1 - 0.025),
      ),
    ),
  ]);
}

/** Arc-length window [a, b] (0..1) of `curve`, for rope runs between hardware. */
class SubCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly base: THREE.Curve<THREE.Vector3>,
    private readonly a: number,
    private readonly b: number,
  ) {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    return this.base.getPointAt(this.a + (this.b - this.a) * t, target);
  }
}

export interface ChainGeometry {
  rope: THREE.BufferGeometry; // risk-coloured
  steel: THREE.BufferGeometry; // padeye (hull), shackles
  cell: THREE.BufferGeometry | null; // aluminium load cell
}

/** Chain hardware along `curve` (hull eye → bollard eye). The load cell sits 35 %
 *  of the length from the bollard; lines without a sensor get rope + shackles only. */
export function chainGeometry(curve: THREE.Curve<THREE.Vector3>, withSensor: boolean): ChainGeometry {
  const L = curve.getLength();
  const u = (s: number) => THREE.MathUtils.clamp(s / L, 0, 1);
  const at = (s: number) => curve.getPointAt(u(s));
  const dir = (s: number) => curve.getTangentAt(u(s));
  const rope = (s0: number, s1: number) =>
    new THREE.TubeGeometry(new SubCurve(curve, u(s0), u(s1)), Math.max(4, Math.ceil((s1 - s0) / 1.5)), ROPE_REAL_R, 6, false);
  const link = (s: number) => orient(shackle(), at(s), dir(s));

  // shortcut: plate always faces −z; on bow/stern curves it cuts slightly into the plating, orient by the hullHalfBeamAt slope if visible when zoomed.
  const hullEye = orient(padeyeGeometry(0.5, 0.11), at(0), new THREE.Vector3(0, 0, 1));
  const steel = [hullEye, link(SHACKLE / 2), link(L - SHACKLE / 2)];
  const ropes: THREE.BufferGeometry[] = [];
  let cell: THREE.BufferGeometry | null = null;

  if (withSensor && L > 4 * (CELL + 2 * SHACKLE)) {
    const sc = L * 0.65; // 35 % from the bollard
    const c0 = sc - CELL / 2;
    const c1 = sc + CELL / 2;
    steel.push(link(c0 - SHACKLE / 2), link(c1 + SHACKLE / 2));
    ropes.push(rope(SHACKLE, c0 - SHACKLE), rope(c1 + SHACKLE, L - SHACKLE));
    cell = orient(
      merge([
        new THREE.BoxGeometry(0.09, 0.11, CELL - 0.08),
        // strain-gauge pockets + end lugs
        new THREE.BoxGeometry(0.095, 0.05, 0.14).translate(0, 0, 0.05),
        new THREE.BoxGeometry(0.05, 0.07, 0.04).translate(0, 0, CELL / 2 - 0.02),
        new THREE.BoxGeometry(0.05, 0.07, 0.04).translate(0, 0, -CELL / 2 + 0.02),
      ]),
      at(sc),
      dir(sc),
    );
  } else {
    ropes.push(rope(SHACKLE, L - SHACKLE));
  }
  return { rope: ropes.length > 1 ? merge(ropes) : ropes[0], steel: merge(steel), cell };
}

/** Screen-space minimum rope width: inflates the tube along its normals so a real
 *  9 cm rope still reads as ~2 px (the previous 1 m-thick look) from the overview camera. */
export function useRopeInflate(mid: THREE.Vector3) {
  const inflate = useMemo(() => ({ value: 0 }), []);
  const onBeforeCompile = useMemo(
    () => (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uInflate = inflate;
      shader.vertexShader =
        "uniform float uInflate;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = vec3( position ) + normal * uInflate;");
    },
    [inflate],
  );
  useFrame(({ camera, size }) => {
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 46;
    const worldPerPx = (2 * camera.position.distanceTo(mid) * Math.tan((fov * Math.PI) / 360)) / size.height;
    inflate.value = Math.max(0, 1.1 * worldPerPx - ROPE_REAL_R);
  });
  return onBeforeCompile;
}

/* ────────────────────────── bollard sensor station ─────────────────────── */

const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
  const len = a.distanceTo(b);
  return orient(new THREE.CylinderGeometry(r, r, len, 6).rotateX(Math.PI / 2), a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a));
};

/** Piezo disc(s), cable run, gateway box and warning beacon beside one bollard.
 *  Local origin = bollard base on the deck. Rendered only when a sensor line is attached. */
export function SensorStation({ lines }: { lines: LineStatus[] }) {
  const sensors = lines.filter(isSensorLine).slice(0, 2);
  const danger = lines.some((l) => effectiveRisk(l) === "DANGER");
  const n = sensors.length;

  const geo = useMemo(() => {
    const discs: THREE.BufferGeometry[] = [];
    const ceramics: THREE.BufferGeometry[] = [];
    const red: THREE.BufferGeometry[] = [];
    const black: THREE.BufferGeometry[] = [];
    const clips: THREE.BufferGeometry[] = [];
    for (let k = 0; k < n; k++) {
      const y = 0.62 - k * 0.28;
      const z = k * 0.06;
      // brass ring + white ceramic centre on the neck's −x face
      discs.push(new THREE.CylinderGeometry(0.125, 0.125, 0.012, 24).rotateZ(Math.PI / 2).translate(-0.31, y, z));
      ceramics.push(new THREE.CylinderGeometry(0.08, 0.08, 0.014, 20).rotateZ(Math.PI / 2).translate(-0.318, y, z));
      for (const [wires, dz] of [
        [red, 0.012],
        [black, -0.012],
      ] as const) {
        const pts = [
          new THREE.Vector3(-0.33, y - 0.13, z + dz),
          new THREE.Vector3(-0.36, 0.16, z + dz),
          new THREE.Vector3(-0.62, 0.012, z + dz),
          new THREE.Vector3(-0.7, 0.012, z + dz),
        ];
        for (let i = 0; i < pts.length - 1; i++) wires.push(rod(pts[i], pts[i + 1], 0.008));
      }
      clips.push(new THREE.BoxGeometry(0.03, 0.02, 0.05).translate(-0.5, 0.012, z));
    }
    if (n === 0) return null;
    return {
      discs: merge(discs),
      ceramics: merge(ceramics),
      red: merge(red),
      black: merge(black),
      clips: merge(clips),
    };
  }, [n]);
  useEffect(() => () => Object.values(geo ?? {}).forEach((g) => g.dispose()), [geo]);

  const spin = useRef<THREE.Group>(null);
  const lens = useRef<THREE.MeshStandardMaterial>(null);
  const light = useRef<THREE.PointLight>(null);
  useFrame((state) => {
    if (!danger) return;
    const t = state.clock.elapsedTime;
    if (spin.current) spin.current.rotation.y = t * 7;
    const pulse = 0.5 + 0.5 * Math.sin(t * 7);
    if (lens.current) lens.current.emissiveIntensity = 1.2 + 2.2 * pulse;
    if (light.current) light.current.intensity = 2 + 6 * pulse;
  });

  if (!geo) return null;
  return (
    <group>
      <mesh geometry={geo.discs}>
        <meshStandardMaterial color="#b8933f" metalness={0.85} roughness={0.35} />
      </mesh>
      <mesh geometry={geo.ceramics}>
        <meshStandardMaterial color="#f1efe8" roughness={0.6} />
      </mesh>
      <mesh geometry={geo.red}>
        <meshStandardMaterial color="#b3261e" roughness={0.5} />
      </mesh>
      <mesh geometry={geo.black}>
        <meshStandardMaterial color="#151515" roughness={0.5} />
      </mesh>
      <mesh geometry={geo.clips}>
        <meshStandardMaterial color="#202020" roughness={0.7} />
      </mesh>
      {/* gateway junction box (Arduino / HX711 / relay inside, lid closed) */}
      <group position={[-1.0, 0, 0]}>
        <mesh position={[0, 0.09, 0]}>
          <boxGeometry args={[0.6, 0.18, 0.4]} />
          <meshStandardMaterial color="#9ea3a8" roughness={0.55} metalness={0.1} />
        </mesh>
        <mesh position={[0, 0.19, 0]}>
          <boxGeometry args={[0.58, 0.02, 0.38]} />
          <meshStandardMaterial color="#b4b8bc" roughness={0.5} />
        </mesh>
      </group>
      {/* red rotating warning beacon: lit and spinning only while a line is DANGER */}
      <group position={[-1.0, 0, -0.5]}>
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[0.22, 0.08, 0.22]} />
          <meshStandardMaterial color="#141414" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.24, 20]} />
          <meshStandardMaterial
            ref={lens}
            color="#c41f1f"
            emissive="#ff2a1a"
            emissiveIntensity={danger ? 1.5 : 0}
            transparent
            opacity={0.85}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0, 0.32, 0]}>
          <sphereGeometry args={[0.09, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#c41f1f" emissive="#ff2a1a" emissiveIntensity={danger ? 1 : 0} roughness={0.25} />
        </mesh>
        {danger && (
          <group ref={spin} position={[0, 0.2, 0]}>
            <mesh position={[0.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <coneGeometry args={[0.14, 0.7, 12, 1, true]} />
              <meshBasicMaterial
                color="#ff3322"
                transparent
                opacity={0.35}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <pointLight ref={light} position={[0.2, 0, 0]} color="#ff2a1a" intensity={4} distance={9} decay={2} />
          </group>
        )}
      </group>
    </group>
  );
}
