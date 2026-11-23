import { useContext, useMemo } from "react";
import { Html, Line } from "@react-three/drei";
import { ShipGlb } from "../models/ShipGlb";
import { DayCtx } from "../PortScene";
import { BOLLARD_Z, QUAY_TOP, type ContextPlacement, type TwinLayout } from "../layout";
import { ACCENT, SCENE_RISK } from "../palette";
import { BERTH_TONE, berthCheck, exposureFor, terminalFor } from "../../lib/northPort";
import type { BerthCheck, Exposure, MarineContext, PortCalls } from "../../lib/types";

interface Hull {
  key: string;
  x: number;
  z: number;
  length: number;
  beam: number;
  exposure: Exposure | null;
  check: BerthCheck;
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const TONE_COLOR = { NORMAL: SCENE_RISK.NORMAL.emissive, CAUTION: SCENE_RISK.CAUTION.emissive, DANGER: SCENE_RISK.DANGER.emissive, OFFLINE: "#8a90a6" };

/** 수면 위 선체 둘레 사각형: 바람이 기준(12 m/s) 이상이고 횡풍 비율이 높은 선박 강조. */
function ExposureHalo({ hull }: { hull: Hull }) {
  const hx = hull.length / 2 + 6;
  const hz = hull.beam / 2 + 5;
  const pts: [number, number, number][] = [[-hx, 0.4, -hz], [hx, 0.4, -hz], [hx, 0.4, hz], [-hx, 0.4, hz], [-hx, 0.4, -hz]];
  return (
    <group position={[hull.x, 0, hull.z]}>
      <Line points={pts} color={SCENE_RISK.CAUTION.emissive} lineWidth={3} transparent opacity={0.9} depthWrite={false} />
    </group>
  );
}

/** 안벽 위 띠: 회색은 배정 선석 길이(평균), 색 띠는 필요 길이 LOA+1.5B(적합·여유 부족·미달). */
function BerthStrip({ hull }: { hull: Hull }) {
  if (hull.check.status === "UNKNOWN" || !hull.check.requiredM || !hull.check.berthM) return null;
  const y = QUAY_TOP + 0.06;
  return (
    <group position={[hull.x, y, -5]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[hull.check.berthM, 3]} />
        <meshBasicMaterial color="#c9ced8" transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <planeGeometry args={[hull.check.requiredM, 1.4]} />
        <meshBasicMaterial color={TONE_COLOR[BERTH_TONE[hull.check.status]]} transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** 접안 등록 중 볼라드 선택 표시: 후보는 옅은 링, 선택은 진한 링. */
function PickRing({ x, selected }: { x: number; selected: boolean }) {
  return (
    <mesh position={[x, QUAY_TOP + 0.09, BOLLARD_Z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={50}>
      <ringGeometry args={selected ? [2.6, 3.6, 40] : [2.8, 3.3, 40]} />
      <meshBasicMaterial color={ACCENT} transparent opacity={selected ? 0.95 : 0.45} depthWrite={false} depthTest={false} />
    </mesh>
  );
}

const cursor = (on: boolean) => (document.body.style.cursor = on ? "pointer" : "");

/** 관제 보조 표시: Port-MIS 실데이터 선박(센서 없음), 바람 노출 강조, 선석 길이 점검. */
export function ControlOverlay({
  layout,
  marine,
  portCalls,
  onSelect,
  pick,
}: {
  layout: TwinLayout;
  marine: MarineContext | null;
  portCalls: PortCalls | null;
  /** 실데이터 선박 클릭(접안 등록 카드 열기). */
  onSelect?: (c: ContextPlacement) => void;
  /** 접안 등록 중 볼라드 후보·선택. */
  pick?: { candidates: string[]; selected: string[] } | null;
}) {
  const day = useContext(DayCtx);
  const terminals = portCalls?.terminals ?? [];
  const fallback = terminals.find((t) => t.key === portCalls?.defaultTerminal) ?? null;
  const warn = marine?.pilotage.status === "APPROACHING" || marine?.pilotage.status === "EXCEEDED";

  const hulls = useMemo<Hull[]>(() => {
    const managed = layout.ships.map((s) => {
      const t = terminalFor(s.vessel.berthId, terminals);
      const heading = (t ?? fallback)?.seawardDeg;
      return {
        key: s.vessel.vesselId, x: s.x, z: s.z, length: s.length, beam: s.beam,
        exposure: heading == null ? null : exposureFor(marine?.windSpeedMs ?? null, marine?.windDirDeg ?? null, heading),
        check: berthCheck(s.vessel.lengthOverallM, s.beam, t?.berthM),
      };
    });
    const real = layout.contextShips.map((c) => {
      const heading = (c.port.terminal ?? fallback)?.seawardDeg;
      return {
        key: `pm-${c.port.callSign}`, x: c.x, z: c.z, length: c.length, beam: c.beam,
        exposure: heading == null ? null : exposureFor(marine?.windSpeedMs ?? null, marine?.windDirDeg ?? null, heading),
        check: c.port.berthCheck,
      };
    });
    return [...managed, ...real];
  }, [layout, marine, terminals, fallback]);

  return (
    <group>
      {layout.contextShips.map((c) => (
        <group
          key={`pm-${c.port.callSign}`}
          position={[c.x, 0, c.z]}
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.(c);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            if (onSelect) cursor(true);
          }}
          onPointerOut={() => cursor(false)}
        >
          <ShipGlb dims={c} seed={hash(c.port.callSign) % 97} day={day} />
          <Html position={[0, c.deckY * 2.4 + 8, 0]} center zIndexRange={[6, 0]} style={{ pointerEvents: "none" }}>
            <div className="twin-tag twin-tag--real">
              <b>{c.port.name}</b>
              <span>{portCalls?.sample ? "예시 · 센서 없음" : "실데이터 · 센서 없음"}</span>
              {c.port.longStay && <span className="twin-tag-flag">장기 계류 {Math.round(c.port.hoursInPort ?? 0)}시간</span>}
            </div>
          </Html>
        </group>
      ))}
      {warn && hulls.filter((h) => h.exposure?.high).map((h) => <ExposureHalo key={`ex-${h.key}`} hull={h} />)}
      {hulls.map((h) => (
        <BerthStrip key={`bs-${h.key}`} hull={h} />
      ))}
      {pick &&
        layout.bollards
          .filter((b) => b.bollardId && pick.candidates.includes(b.bollardId))
          .map((b) => <PickRing key={`pk-${b.id}`} x={b.x} selected={pick.selected.includes(b.bollardId!)} />)}
    </group>
  );
}
