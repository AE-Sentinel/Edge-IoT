import { useEffect, useState } from "react";
import { api } from "./api";
import type {
  BerthCheck,
  BerthCheckStatus,
  Exposure,
  MarineContext,
  PilotageStatus,
  PortCalls,
  RiskLevel,
  Terminal,
} from "./types";

/** 상태 → 기존 badge 색(정상·주의·위험·회색). */
export const PILOTAGE_TONE: Record<PilotageStatus, RiskLevel | "OFFLINE"> = {
  NORMAL: "NORMAL",
  APPROACHING: "CAUTION",
  EXCEEDED: "DANGER",
  UNKNOWN: "OFFLINE",
};
export const PILOTAGE_LABEL: Record<PilotageStatus, string> = {
  NORMAL: "정상",
  APPROACHING: "근접",
  EXCEEDED: "초과",
  UNKNOWN: "미상",
};
export const BERTH_TONE: Record<BerthCheckStatus, RiskLevel | "OFFLINE"> = {
  PASS: "NORMAL",
  MARGINAL: "CAUTION",
  FAIL: "DANGER",
  UNKNOWN: "OFFLINE",
};
export const BERTH_LABEL: Record<BerthCheckStatus, string> = {
  PASS: "선석 적합",
  MARGINAL: "선석 여유 부족",
  FAIL: "선석 길이 미달",
  UNKNOWN: "선석 제원 없음",
};
export const PILOTAGE_SCOPE_NOTE = "도선중단 기준 중 풍속(15 m/s)만 판정합니다. 시정·UKC는 데이터가 없어 판정하지 않습니다.";

const DIRS = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
export const compass = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** 백엔드 north_port.exposure와 같은 식: 안벽 법선 대비 |cos|가 횡풍 비율, 육지 쪽 바람이면 이안 방향. */
export function exposureFor(windMs: number | null, windFromDeg: number | null, seawardDeg: number): Exposure | null {
  if (windMs == null || windFromDeg == null) return null;
  const c = Math.cos(((windFromDeg - seawardDeg) * Math.PI) / 180);
  const fraction = Math.abs(c);
  return { beamMs: Math.round(windMs * fraction * 10) / 10, beamFraction: Math.round(fraction * 100) / 100, offBerth: c < 0, high: fraction >= 0.7 };
}

/** 백엔드 north_port.terminal_for와 같은 규칙: 괄호 앞 이름 먼저, 다음 전체 이름. */
export function terminalFor(name: string | null | undefined, terminals: Terminal[]): Terminal | null {
  const n = name ?? "";
  for (const part of [n.split("(")[0], n]) {
    const t = terminals.find((x) => part.includes(x.key));
    if (t) return t;
  }
  return null;
}

/** 백엔드 north_port.berth_check와 같은 식(LOA + 1.5B, 90 % 이상이면 여유 부족). */
export function berthCheck(loa: number | null | undefined, beam: number | null | undefined, berthM: number | null | undefined): BerthCheck {
  if (!loa || !beam || !berthM) return { status: "UNKNOWN", requiredM: null, berthM: berthM ?? null };
  const required = Math.round(loa + 1.5 * beam);
  return { status: berthM >= required ? "PASS" : berthM >= required * 0.9 ? "MARGINAL" : "FAIL", requiredM: required, berthM };
}

// 마지막 응답: 대시보드에서 받은 값을 입출항 탭 등 다른 화면이 바로 표시하고 뒤에서 새로 고침
const lastValue = new Map<() => Promise<unknown>, unknown>();

function usePolling<T>(fetcher: () => Promise<T>, ms: number, demo: boolean, sample: T) {
  const [data, setData] = useState<T | null>(demo ? sample : ((lastValue.get(fetcher) as T | undefined) ?? null));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (demo) return setData(sample);
    let alive = true;
    const load = () =>
      fetcher()
        .then((d) => {
          lastValue.set(fetcher, d);
          if (alive) (setData(d), setError(null));
        })
        .catch((e: Error) => alive && setError(e.message));
    load();
    const t = setInterval(load, ms);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);
  return { data, error };
}

/** 부산 조위관측소 실측(서버 5분 캐시). 시연 모드는 예시 데이터만 반환. */
export const useMarine = (demo: boolean) => usePolling(api.marine, 5 * 60_000, demo, SAMPLE_MARINE);
/** 북항 재항 화물선(서버 10분 캐시). 시연 모드는 예시 데이터만 반환. */
export const usePortCalls = (demo: boolean) => usePolling(api.portCalls, 10 * 60_000, demo, SAMPLE_PORT_CALLS);

// ── 시연 모드 예시 데이터(실데이터 아님, 화면에 "예시"로 표기) ─────────────────────────────
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
const TERMINALS: Terminal[] = [
  { key: "신감만", name: "신감만부두", quayM: 826, berths: 4, berthM: 206, seawardDeg: 210 },
  { key: "자성대", name: "자성대부두", quayM: 1447, berths: 5, berthM: 289, seawardDeg: 180 },
  { key: "신선대", name: "신선대부두", quayM: 1500, berths: 5, berthM: 300, seawardDeg: 160 },
  { key: "감만", name: "감만부두", quayM: 1400, berths: 4, berthM: 350, seawardDeg: 200 },
  { key: "양곡", name: "양곡부두(5부두)", quayM: 371, berths: 1, berthM: 371, seawardDeg: 225 },
];
const PILOT = { limitMs: 15, warnMs: 12, status: "APPROACHING" as const };
export const SAMPLE_MARINE: MarineContext = {
  source: "KHOA",
  station: { code: "DT_0005", name: "부산(예시)", lat: 35.09638, lon: 129.03527 },
  observedAt: at(0.1),
  tideCm: 64,
  tideTrend: "RISING",
  windSpeedMs: 12.6,
  windDirDeg: 25,
  gustMs: 16.2,
  airTempC: 9.8,
  pressureHpa: 1018.2,
  waterTempC: 15.9,
  currentSpeedMs: null,
  currentDirDeg: null,
  nextTide: { type: "HIGH", at: at(-2.5), levelCm: 118 },
  pilotage: PILOT,
  pilotageEvents: [{ at: at(1.2), from: "NORMAL", to: "APPROACHING", windMs: 12.1, gustMs: 15.4 }],
  fetchedAt: at(0.1),
  stale: false,
};
const sampleVessel = (
  callSign: string, name: string, type: string, kind: "container" | "bulk", gt: number, berth: string, hours: number,
) => {
  const loa = Math.round(Math.min(400, Math.max(40, 6.5 * Math.cbrt(gt))));
  const beam = Math.round(Math.min(48, Math.max(11, loa * 0.16)) * 10) / 10;
  const t = terminalFor(berth, TERMINALS);
  return {
    callSign, name, nationality: "예시", type, kind, grossTonnage: gt, berth, arrivedAt: at(hours), departureEta: null,
    loaEstimateM: loa, beamEstimateM: beam, terminal: t && { name: t.name, berthM: t.berthM, seawardDeg: t.seawardDeg },
    berthCheck: berthCheck(loa, beam, t?.berthM), hoursInPort: hours, longStay: hours >= 72,
    exposure: t && exposureFor(SAMPLE_MARINE.windSpeedMs, SAMPLE_MARINE.windDirDeg, t.seawardDeg),
  };
};
export const SAMPLE_PORT_CALLS: PortCalls = {
  source: "MOF_PORT_MIS",
  portAuthority: { code: "020", name: "부산(예시)" },
  window: { from: at(14 * 24).slice(0, 10), to: at(0).slice(0, 10) },
  inPort: [
    sampleVessel("EX001", "SAMPLE PIONEER", "풀컨테이너선", "container", 28000, "신선대부두 3선석", 9),
    sampleVessel("EX002", "SAMPLE HARMONY", "산물선(벌크선)", "bulk", 41000, "5부두 52선석(양곡부두)", 96),
    sampleVessel("EX003", "SAMPLE FEEDER", "풀컨테이너선", "container", 30000, "신감만부두 2선석", 20),
  ],
  recent: [],
  reportsScanned: 0,
  truncated: false,
  fetchedAt: at(0.1),
  stale: false,
  wind: { windSpeedMs: 12.6, gustMs: 16.2, windDirDeg: 25, observedAt: at(0.1), pilotage: PILOT },
  terminals: TERMINALS,
  defaultTerminal: "신선대",
  sample: true,
};
