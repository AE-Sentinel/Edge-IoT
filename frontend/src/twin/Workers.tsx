import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import type { LineStatus } from "../lib/types";
import { BOLLARD_Z, craneXs, QUAY_TOP, type TwinLayout } from "./layout";
import { SCENE_RISK } from "./palette";
import { createWorkers, type Circle, type Worker, type WorkerSite } from "./people";

const WORKER_COUNT = 60;
const MUSTER_Z = -46; // open strip between crane rear legs (z=-36) and the first yard row (z≈-54.7)

// 클레이 인형 (_maestro digital-twin.html peopleMesh 이식): 머리·머리카락·눈·몸통·팔·손·다리·신발 인스턴스
// - 키 약 1.62m 실제 크기, 무광(거칠기 0.9), 색은 인스턴스 번호 해시로 고정
// - 걷기: 다리 ±0.36rad, 팔은 같은 쪽 다리와 반대로 ±0.45rad, 몸 높이 하강, 좌우 기울기 ±0.03rad
function peopleMesh(group: THREE.Group, limit: number) {
  const make = (geometry: THREE.BufferGeometry, count: number, color = 0xffffff) => {
    const mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 }),
      count,
    );
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  };
  const HIP = 0.72, LEG = 0.52, ARM = 0.32, HEAD = HIP + 0.7;
  const limbGeometry = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 10).translate(0, -len / 2, 0); // 위쪽 반구 중심 = 관절
  const torso = make(new THREE.CapsuleGeometry(0.19, 0.2, 6, 16).scale(1, 1, 0.85), limit);
  const head = make(new THREE.SphereGeometry(0.19, 20, 16), limit);
  const hair = make(new THREE.SphereGeometry(0.2, 20, 12).scale(1.04, 0.8, 1.02), limit);
  const eyes = make(new THREE.SphereGeometry(0.024, 8, 6).scale(1, 1.35, 0.6), limit * 2, 0x2b2522);
  const arms = make(limbGeometry(0.064, ARM), limit * 2);
  const hands = make(new THREE.SphereGeometry(0.074, 12, 8), limit * 2);
  const legs = make(limbGeometry(0.098, LEG), limit * 2);
  const shoes = make(new THREE.SphereGeometry(0.082, 12, 8).scale(1.1, 0.85, 1.6), limit * 2);
  const palette = (hexes: number[]) => hexes.map((hex) => new THREE.Color(hex));
  const SKIN = palette([0xf3d5c0, 0xe8bc9a, 0xd29c78, 0xa8734f, 0x7c5238]);
  const HAIR = palette([0x2d2420, 0x4a3326, 0x17161a, 0x7a5233, 0xb08a5a]);
  const SHIRT = palette([0x8fb8de, 0xf2a59b, 0xa6d6b8, 0xc6b5e8, 0xf5d18c, 0x96d2d4, 0xf3b3c6]);
  const PANTS = palette([0x52708f, 0x5f6470, 0x3f4b5f, 0x8a7560, 0xc9b89c]);
  const SHOES = palette([0xf2efe8, 0x3b3e45, 0x8b5e3f, 0xe7e2d6]);
  for (let i = 0; i < limit; i++) {
    const h = Math.imul(i + 1, 2654435761) >>> 0, skin = SKIN[h % 5], shirt = SHIRT[(h >>> 8) % 7];
    torso.setColorAt(i, shirt); head.setColorAt(i, skin); hair.setColorAt(i, HAIR[(h >>> 4) % 5]);
    for (const k of [i * 2, i * 2 + 1]) {
      arms.setColorAt(k, shirt); hands.setColorAt(k, skin); legs.setColorAt(k, PANTS[(h >>> 12) % 5]); shoes.setColorAt(k, SHOES[(h >>> 16) % 4]);
    }
  }
  const root = new THREE.Object3D(), part = new THREE.Object3D(), tip = new THREE.Object3D();
  root.add(part); part.add(tip);
  const put = (mesh: THREE.InstancedMesh, k: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
    part.position.set(x, y, z); part.rotation.set(rx, 0, rz); part.updateMatrixWorld(); mesh.setMatrixAt(k, part.matrixWorld);
  };
  const end = (mesh: THREE.InstancedMesh, k: number, y: number, z: number) => {
    tip.position.set(0, y, z); tip.updateMatrixWorld(); mesh.setMatrixAt(k, tip.matrixWorld);
  };
  const meshes = [torso, head, hair, eyes, arms, hands, legs, shoes];
  const draw = (actors: Worker[]) => {
    torso.count = head.count = hair.count = actors.length;
    eyes.count = arms.count = hands.count = legs.count = shoes.count = actors.length * 2;
    actors.forEach(({ x, z, angle, walking, phase }, i) => {
      const s = walking ? Math.sin(phase) : 0, c = walking ? Math.cos(phase) : 0;
      root.position.set(x, QUAY_TOP - (HIP - 0.06) * (1 - Math.cos(s * 0.36)), z); root.rotation.set(0, angle, c * 0.03); root.updateMatrixWorld();
      put(torso, i, 0, HIP + 0.27, 0); put(head, i, 0, HEAD, 0); put(hair, i, 0, HEAD + 0.06, -0.04);
      for (const k of [0, 1]) {
        const sign = k ? 1 : -1, j = i * 2 + k;
        put(eyes, j, sign * 0.066, HEAD - 0.01, 0.176);
        put(arms, j, sign * 0.215, HIP + 0.45, 0, -sign * s * 0.45, sign * 0.05); end(hands, j, -ARM - 0.05, 0);
        put(legs, j, sign * 0.1, HIP + Math.max(0, -sign * c) * 0.03, 0, sign * s * 0.36); end(shoes, j, -HIP + 0.07, 0.05);
      }
    });
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  };
  const dispose = () => meshes.forEach((m) => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
  return { draw, dispose };
}

/** 안벽 작업자 60명: 계류삭이 걸린 볼라드 주변을 배회하고, 위험 스냅백 반경 안의 인원은 집결지로 대피. */
export function Workers({ layout, lines, zones }: { layout: TwinLayout; lines: LineStatus[]; zones: Circle[] }) {
  const sim = useMemo(() => createWorkers(WORKER_COUNT), []);
  const group = useMemo(() => new THREE.Group(), []);
  const mesh = useMemo(() => peopleMesh(group, WORKER_COUNT), [group]);
  useEffect(() => mesh.dispose, [mesh]);

  const site = useMemo<WorkerSite>(() => {
    const used = new Set(lines.flatMap((l) => (l.bollardId ? [l.bollardId] : [])));
    const homes = layout.bollards.filter((p) => p.bollardId && used.has(p.bollardId)).map((p) => p.x);
    return {
      homes: homes.length ? homes : layout.bollards.map((p) => p.x),
      obstacles: [
        ...layout.bollards.map((p) => ({ x: p.x, z: BOLLARD_Z, r: 1.6 })),
        ...craneXs(layout.quayXMin, layout.quayXMax).flatMap((cx) =>
          [-11, 11].flatMap((dx) => [-6, -36].map((z) => ({ x: cx + dx, z, r: 2.8 }))),
        ),
      ],
      muster: { x: (layout.quayXMin + layout.quayXMax) / 2, z: MUSTER_Z },
      xMin: layout.quayXMin,
      xMax: layout.quayXMax,
    };
  }, [layout, lines]);

  useFrame((_, dt) => mesh.draw(sim.update(dt, site, zones)));

  return (
    <group>
      <primitive object={group} />
      <group position={[site.muster.x, QUAY_TOP + 0.06, site.muster.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[8, 8.6, 48]} />
          <meshBasicMaterial color={SCENE_RISK.NORMAL.emissive} transparent opacity={0.8} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        {/* 이름표는 대피 중에만 표시: 평상시에는 같은 위치의 선박 태그와 겹침 */}
        {zones.length > 0 && (
          <Html position={[0, 6, 0]} center zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
            <div className="twin-tag">
              <i className="twin-tag-dot twin-tag-dot--NORMAL" />
              <b>집결지</b>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}
