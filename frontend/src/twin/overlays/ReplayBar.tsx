import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { LineStatus, PortCallVessel, PortLogEntry, RiskLevel } from "../../lib/types";

/** 시각 t의 장면 상태: 그때까지의 마지막 위험 판정(계류삭별), 그때 재항 중이던 실데이터 선박. ``entries``는 오래된 순. */
export function replayState(
  entries: PortLogEntry[],
  t: string,
  inPort: PortCallVessel[],
): { risk: Map<string, { level: RiskLevel; score: number }>; vessels: PortCallVessel[] } {
  const ts = Date.parse(t);
  const risk = new Map<string, { level: RiskLevel; score: number }>();
  const departedAfter = new Map<string, PortLogEntry>();
  for (const e of entries) {
    const at = Date.parse(e.at);
    if (e.kind === "RISK_EVENT" && e.lineId && e.riskLevel && at <= ts) risk.set(e.lineId, { level: e.riskLevel, score: e.riskScore ?? 0 });
    if (e.kind === "PORT_DEPARTURE" && e.callSign && at > ts) departedAfter.set(e.callSign, e);
  }
  // shortcut: vessels that both arrived and left inside the window come from the log entry (GT → length); earlier arrivals are not in the log.
  const left = entries
    .filter((e) => e.kind === "PORT_ARRIVAL" && e.callSign && Date.parse(e.at) <= ts && departedAfter.has(e.callSign))
    .map((e): PortCallVessel => {
      const loa = e.grossTonnage ? Math.round(Math.min(400, Math.max(40, 6.5 * Math.cbrt(e.grossTonnage)))) : null;
      return {
        callSign: e.callSign!, name: e.vesselName ?? e.callSign!, nationality: "", type: "", kind: e.shipKind ?? "generic",
        grossTonnage: e.grossTonnage ?? null, berth: e.berth ?? "", arrivedAt: e.at, departureEta: null,
        loaEstimateM: loa, beamEstimateM: null, terminal: null, berthCheck: { status: "UNKNOWN", requiredM: null, berthM: null },
        hoursInPort: (ts - Date.parse(e.at)) / 3_600_000, longStay: false,
      };
    });
  const still = inPort
    .filter((v) => v.arrivedAt && Date.parse(v.arrivedAt) <= ts)
    .map((v) => ({ ...v, hoursInPort: (ts - Date.parse(v.arrivedAt!)) / 3_600_000, longStay: ts - Date.parse(v.arrivedAt!) >= 72 * 3_600_000 }));
  return { risk, vessels: [...still, ...left] };
}

/** 재생 시 장면에 넘길 계류삭: 위험 단계만 그 시각 기준으로 바꿈(기록 없는 계류삭은 정상). */
export const replayLines = (lines: LineStatus[], risk: Map<string, { level: RiskLevel; score: number }>) =>
  lines.map((l) => {
    const r = risk.get(l.lineId);
    return { ...l, riskLevel: r?.level ?? "NORMAL", riskScore: r?.score ?? 0 };
  });

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** 3D 장면 아래 재생 막대: 관제일지 항목을 한 단계씩 넘기며 그 시각의 상태를 표시. */
export function ReplayBar({
  entries,
  index,
  onIndex,
  onExit,
}: {
  entries: PortLogEntry[];
  index: number;
  onIndex: (i: number) => void;
  onExit: () => void;
}) {
  const cur = entries[index];
  return (
    <section className="twin-replay" aria-label="관제일지 재생">
      <b>기록 재생 중 · 실시간 아님</b>
      {cur ? (
        <>
          <button className="icon" onClick={() => onIndex(Math.max(0, index - 1))} disabled={index === 0} aria-label="이전 기록">
            <ChevronLeft size={18} />
          </button>
          <input
            type="range"
            min={0}
            max={entries.length - 1}
            value={index}
            onChange={(e) => onIndex(Number(e.target.value))}
            aria-label="재생 위치"
          />
          <button
            className="icon"
            onClick={() => onIndex(Math.min(entries.length - 1, index + 1))}
            disabled={index === entries.length - 1}
            aria-label="다음 기록"
          >
            <ChevronRight size={18} />
          </button>
          <span className="num">
            {index + 1}/{entries.length} · {fmt(cur.at)} · {cur.title}
          </span>
        </>
      ) : (
        <span>재생할 기록이 없습니다.</span>
      )}
      <button className="btn-sm" onClick={onExit}>
        <X size={16} aria-hidden /> 재생 종료
      </button>
    </section>
  );
}
