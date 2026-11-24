import { useEffect, useMemo, useRef, useState } from "react";
import type { Bollard, LineStatus, LiveData, MooringOps, RiskLevel, Vessel } from "../lib/types";
import { MAX_LINES_PER_BOLLARD } from "../lib/realVesselMooring";
import { SAMPLE_PORT_CALLS } from "../lib/northPort";

/* Self-contained live simulation for the digital twin: no backend, no auth.
 * Drives the public /demo route and doubles as a presentation mode. Risk
 * scores random-walk while one scripted line cycles 정상→주의→위험→복구 so the
 * snap-back zone and alert states can be seen on a loop. */

const now = () => new Date().toISOString();

const VESSELS: Vessel[] = [
  {
    vesselId: "V-HANBADA", name: "HANBADA STAR", siteId: "busan", berthId: "PNC-1",
    imo: "9312878", vesselType: "Container", lengthOverallM: 232, lat: 35.0765, lon: 128.8082,
    status: "BERTHED", createdAt: now(), updatedAt: now(),
  },
  {
    vesselId: "V-GLORY", name: "BUSAN GLORY", siteId: "busan", berthId: "PNC-2",
    imo: "9455551", vesselType: "Bulk Carrier", lengthOverallM: 178, lat: 35.0771, lon: 128.8103,
    status: "BERTHED", createdAt: now(), updatedAt: now(),
  },
  {
    vesselId: "V-SEBO", name: "SEBO PIONEER", siteId: "busan", berthId: "PNC-3",
    imo: "9204219", vesselType: "Tanker", lengthOverallM: 146, lat: 35.0777, lon: 128.8121,
    status: "BERTHED", createdAt: now(), updatedAt: now(),
  },
  {
    vesselId: "V-ARIRANG", name: "ARIRANG EXPRESS", siteId: "busan", berthId: "PNC-4",
    imo: "9786451", vesselType: "Container", lengthOverallM: 199, lat: 35.0612, lon: 128.8419,
    status: "APPROACHING", createdAt: now(), updatedAt: now(),
  },
  {
    vesselId: "V-DONGBAEK", name: "DONGBAEK", siteId: "busan", berthId: "PNC-1",
    imo: "9123441", vesselType: "General Cargo", lengthOverallM: 118, lat: 35.05, lon: 128.9,
    status: "DEPARTED", createdAt: now(), updatedAt: now(),
  },
];

interface Seed { lineId: string; vesselId: string | null; bollardId: string; score: number }

// Every seed represents one sensor-equipped line; bollardId is only its quay
// attachment point and vesselId is the transient berthing association.
const SEEDS: Seed[] = [
  { lineId: "L-101", vesselId: "V-HANBADA", bollardId: "Q-A01", score: 0.12 },
  { lineId: "L-102", vesselId: "V-HANBADA", bollardId: "Q-A01", score: 0.2 }, // shares Q-A01 with L-101 (2 lines, 1 bollard)
  { lineId: "L-103", vesselId: "V-HANBADA", bollardId: "Q-A05", score: 0.3 }, // scripted incident line
  { lineId: "L-104", vesselId: "V-HANBADA", bollardId: "Q-A07", score: 0.16 },
  { lineId: "L-201", vesselId: "V-GLORY", bollardId: "Q-B02", score: 0.18 },
  { lineId: "L-202", vesselId: "V-GLORY", bollardId: "Q-B04", score: 0.52 },
  { lineId: "L-203", vesselId: "V-GLORY", bollardId: "Q-B06", score: 0.22 },
  { lineId: "L-301", vesselId: "V-SEBO", bollardId: "Q-C02", score: 0.1 },
  { lineId: "L-302", vesselId: "V-SEBO", bollardId: "Q-C04", score: 0.14 },
  { lineId: "L-303", vesselId: "V-SEBO", bollardId: "Q-C06", score: 0.25 },
  { lineId: "L-401", vesselId: "V-ARIRANG", bollardId: "Q-D02", score: 0.08 },
  { lineId: "L-402", vesselId: "V-ARIRANG", bollardId: "Q-D04", score: 0.08 },
  { lineId: "L-901", vesselId: null, bollardId: "Q-A09", score: 0.2 },
];

const levelOf = (score: number): RiskLevel =>
  score >= 0.7 ? "DANGER" : score >= 0.45 ? "CAUTION" : "NORMAL";

// Fixed shore bollards behind the demo lines (attachment assets only).
const BOLLARDS: Bollard[] = Array.from(new Set(SEEDS.map((s) => s.bollardId))).map((id, i) => ({
  bollardId: id,
  siteId: "busan",
  berthId: "PNC",
  positionM: i * 20,
  label: id,
  twinSlot: null,
  createdAt: now(),
  updatedAt: now(),
}));

function makeLine(s: Seed): LineStatus {
  return {
    lineId: s.lineId,
    siteId: "busan",
    berthId: "PNC",
    riskLevel: levelOf(s.score),
    riskScore: s.score,
    updatedAt: now(),
    layout: { anchorX: 0, anchorY: 0, headingDeg: 0 },
    lastEventId: null,
    snapbackZone: null,
    deviceOnline: true,
    sensorMode: "VIRTUAL",
    sensorId: null,
    sensorBoundAt: now(),
    bollardId: s.bollardId,
    vesselId: s.vesselId,
  };
}

/* Port-MIS 자동 계류 시연: 운영의 backend port_mooring_sync와 같은 규칙. 예시 재항 선박마다 LOA별
 * 계류삭 6~12개(센서 없음, 관제 대기)를 볼라드당 2개씩, 1.1 x LOA 간격의 자기 볼라드에 연결함. */
const lineCount = (loa: number) => (loa < 120 ? 6 : loa < 200 ? 8 : loa < 280 ? 10 : 12);
const pad = (n: number) => String(n).padStart(2, "0");
const AUTO = SAMPLE_PORT_CALLS.inPort.map((p) => {
  const key = p.callSign.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const loa = p.loaEstimateM ?? 150;
  const vessel: Vessel = {
    vesselId: `pm-${key}`, name: p.name, siteId: "busan", berthId: p.berth, vesselType: p.type, lengthOverallM: p.loaEstimateM,
    status: "BERTHED", callSign: p.callSign, nationality: p.nationality, grossTonnage: p.grossTonnage,
    portCallArrivedAt: p.arrivedAt, source: "PORT_MIS", createdAt: now(), updatedAt: now(),
  };
  const n = lineCount(loa);
  const posts = Math.ceil(n / MAX_LINES_PER_BOLLARD);
  const bollards: Bollard[] = Array.from({ length: posts }, (_, i) => ({
    bollardId: `pmb-${key}-${pad(i + 1)}`, siteId: "busan", berthId: p.berth, positionM: (i * 1.1 * loa) / Math.max(1, posts - 1),
    label: `${key}-${pad(i + 1)}`, twinSlot: null, source: "PORT_MIS", createdAt: now(), updatedAt: now(),
  }));
  const lines: LineStatus[] = Array.from({ length: n }, (_, j) => ({
    ...makeLine({ lineId: `pml-${key}-${pad(j + 1)}`, vesselId: vessel.vesselId, bollardId: bollards[Math.floor(j / MAX_LINES_PER_BOLLARD)].bollardId, score: 0 }),
    berthId: p.berth, deviceOnline: false, sensorMode: "PENDING", sensorBoundAt: null,
  }));
  return { vessel, bollards, lines };
});
const ALL_BOLLARDS = [...BOLLARDS, ...AUTO.flatMap((a) => a.bollards)];

/** Scripted 100 s incident cycle for L-103: calm → rising → DANGER → recover. */
function scriptedScore(tSec: number): number {
  const t = tSec % 100;
  if (t < 30) return 0.25 + (t / 30) * 0.15; // calm drift up
  if (t < 55) return 0.4 + ((t - 30) / 25) * 0.28; // escalate through CAUTION
  if (t < 80) return 0.82 + Math.sin(t * 2.1) * 0.06; // hold in DANGER
  return 0.82 - ((t - 80) / 20) * 0.6; // recover
}

export function useDemoLive(): LiveData {
  const [lines, setLines] = useState<LineStatus[]>(() => [...SEEDS.map(makeLine), ...AUTO.flatMap((a) => a.lines)]);
  const [vessels, setVessels] = useState<Vessel[]>(() => [...VESSELS, ...AUTO.map((a) => a.vessel)]);
  const epoch = useRef(Date.now());
  const linesRef = useRef(lines);
  linesRef.current = lines;

  // 실데이터 선박 접안 등록 시연: 백엔드 대신 메모리 상태를 바꾸며 운영과 같은 규칙(볼라드당 2개)을 적용
  const mooring = useMemo<MooringOps>(() => {
    let seq = 0;
    return {
      async createVessel(body) {
        const v: Vessel = { vesselId: `V-DEMO-${Date.now().toString(36)}`, imo: null, createdAt: now(), updatedAt: now(), ...body };
        setVessels((prev) => [...prev, v]);
        return v;
      },
      async attachLine(lineId, vesselId) {
        const l = linesRef.current.find((x) => x.lineId === lineId);
        if (!l) throw new Error(`계류삭 ${lineId}을(를) 찾을 수 없습니다.`);
        if (l.vesselId) throw new Error(`계류삭 ${lineId}은(는) 이미 다른 선박에 연결되어 있습니다.`);
        setLines((prev) => prev.map((x) => (x.lineId === lineId ? { ...x, vesselId, updatedAt: now() } : x)));
      },
      async createLine({ siteId, berthId, bollardId, vesselId }) {
        if (linesRef.current.filter((l) => l.bollardId === bollardId).length >= MAX_LINES_PER_BOLLARD)
          throw new Error(`볼라드 ${bollardId}에 이미 계류삭 ${MAX_LINES_PER_BOLLARD}개가 연결되어 있습니다(부두 안전 기준).`);
        const line: LineStatus = {
          ...makeLine({ lineId: `L-D${++seq}`, vesselId, bollardId, score: 0 }),
          siteId, berthId, riskLevel: "NORMAL", deviceOnline: false, sensorMode: "PENDING", sensorBoundAt: null,
        };
        setLines((prev) => [...prev, line]);
      },
    };
  }, []);

  useEffect(() => {
    const tick = setInterval(() => {
      const tSec = (Date.now() - epoch.current) / 1000;
      setLines((prev) =>
        prev.map((l) => {
          if (l.sensorMode === "PENDING") return l; // 센서 없는 계류삭은 값이 없음
          let score: number;
          if (l.lineId === "L-103") {
            score = scriptedScore(tSec);
          } else {
            const drift = (Math.random() - 0.5) * 0.06;
            const seed = SEEDS.find((s) => s.lineId === l.lineId)?.score ?? 0.2;
            score = Math.min(0.68, Math.max(0.04, l.riskScore + drift + (seed - l.riskScore) * 0.05));
          }
          const riskLevel = levelOf(score);
          return {
            ...l,
            riskScore: Math.round(score * 100) / 100,
            riskLevel,
            snapbackZone:
              riskLevel === "DANGER" ? { radiusMeters: 28, polygon: [] } : null,
            updatedAt: now(),
          };
        }),
      );
    }, 2000);
    return () => clearInterval(tick);
  }, []);

  return useMemo<LiveData>(
    () => ({
      lines,
      vessels,
      bollards: ALL_BOLLARDS,
      summary: null,
      loaded: true,
      error: null,
      reload: () => {},
      realtimeState: "connected",
      lastRealtimeAt: null,
      liveReadings: {},
      mooring,
    }),
    [lines, vessels, mooring],
  );
}
