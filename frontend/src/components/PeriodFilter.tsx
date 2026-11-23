import { useMemo, useState } from "react";
import { fmtRange, presetRange, type Preset, type Range } from "../lib/stats";

const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "오늘" },
  { key: "7d", label: "7일" },
  { key: "30d", label: "30일" },
  { key: "custom", label: "직접 선택" },
];

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** 기간·선석 필터 상태. 기간 프리셋을 고른 시각 기준으로 범위를 고정해 화면 숫자가 서로 맞도록 유지. */
export function usePeriod(initial: Preset = "7d") {
  const [preset, setPreset] = useState<Preset>(initial);
  const [custom, setCustom] = useState(() => {
    const today = new Date();
    return { from: ymd(new Date(+today - 6 * 86_400_000)), to: ymd(today) };
  });
  const [berthId, setBerthId] = useState("");
  const [now, setNow] = useState(() => new Date());
  const range: Range = useMemo(() => presetRange(preset, now, custom), [preset, now, custom]);
  return {
    preset,
    setPreset: (p: Preset) => {
      setPreset(p);
      setNow(new Date());
    },
    custom,
    setCustom,
    berthId,
    setBerthId,
    range,
  };
}

/** 필터 한 줄: 기간(프리셋 먼저, 직접 선택은 날짜 2개) + 기간 표기 + 선석. 아래 모든 수치·차트에 적용. */
export function PeriodFilter({
  period,
  berths,
}: {
  period: ReturnType<typeof usePeriod>;
  berths: string[];
}) {
  const { preset, setPreset, custom, setCustom, berthId, setBerthId, range } = period;
  return (
    <div className="filters period">
      <div className="seg" role="group" aria-label="기간">
        {PRESETS.map((p) => (
          <button key={p.key} aria-pressed={preset === p.key} onClick={() => setPreset(p.key)}>
            {p.label}
          </button>
        ))}
      </div>
      {preset === "custom" && (
        <span className="period-dates">
          <input
            type="date"
            className="select"
            aria-label="시작일"
            value={custom.from}
            onChange={(e) => setCustom({ ...custom, from: e.target.value })}
          />
          <span aria-hidden>~</span>
          <input
            type="date"
            className="select"
            aria-label="종료일"
            value={custom.to}
            onChange={(e) => setCustom({ ...custom, to: e.target.value })}
          />
        </span>
      )}
      <select className="select" aria-label="선석" value={berthId} onChange={(e) => setBerthId(e.target.value)}>
        <option value="">선석 전체</option>
        {berths.map((b) => (
          <option key={b} value={b}>
            {b}
          </option>
        ))}
      </select>
      <span className="period-text num">{fmtRange(range)}</span>
    </div>
  );
}
