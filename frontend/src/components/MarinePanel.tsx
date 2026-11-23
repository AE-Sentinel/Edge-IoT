import type { MarineContext } from "../lib/types";
import { compass, PILOTAGE_LABEL, PILOTAGE_SCOPE_NOTE, PILOTAGE_TONE } from "../lib/northPort";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { CountUp } from "./CountUp";

const fmt = (v: number | null, unit: string, digits = 1) =>
  v == null ? (
    "—"
  ) : (
    <>
      <CountUp value={v} digits={digits} /> {unit}
    </>
  );
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const TREND = { RISING: "↑ 상승", FALLING: "↓ 하강", STEADY: "→ 정체" } as const;

/** 오른쪽 열: 국립해양조사원 부산 조위관측소 실측(조위·바람·유속)과 도선 풍속 기준. 시연 모드는 예시 데이터. */
export function MarinePanel({ data, error, demo }: { data: MarineContext | null; error: string | null; demo: boolean }) {
  const station = data ? `${data.station.name ?? "부산"} 조위관측소 (${data.station.code})` : "";
  return (
    <Panel
      title="부산항 해양 실측"
      at={data?.observedAt}
      loading={!demo && !data && !error}
      error={!data ? error : null}
      guide="marine"
      skeleton={<Skeleton variant="tiles" />}
    >
      {data && (
        <>
          <p className="pn-sub">
            {demo ? "예시 데이터(시연 모드) · 실측 아님" : `실데이터 · 국립해양조사원 ${station}`}
            {data.stale && " · 최신 조회 실패로 직전 값 표시"}
          </p>
          <p className="np-row" title={PILOTAGE_SCOPE_NOTE}>
            <span>도선 풍속 기준 {data.pilotage.limitMs} m/s</span>
            <span className={`badge badge--${PILOTAGE_TONE[data.pilotage.status]}`}>
              {PILOTAGE_LABEL[data.pilotage.status]}
            </span>
            <span className="pn-sub">근접 {data.pilotage.warnMs} m/s 또는 순간 {data.pilotage.limitMs} m/s · 시정·UKC 미판정</span>
          </p>
          <div className="kv">
            <div>
              <span>조위</span>
              <b>
                {fmt(data.tideCm, "cm", 0)} {data.tideTrend && TREND[data.tideTrend]}
              </b>
            </div>
            <div>
              <span>다음 {data.nextTide?.type === "HIGH" ? "고조" : "저조"}</span>
              <b>
                {data.nextTide ? (
                  <>
                    {hhmm(data.nextTide.at)} · {fmt(data.nextTide.levelCm, "cm", 0)}
                  </>
                ) : (
                  "—"
                )}
              </b>
            </div>
            <div>
              <span>풍속{data.windDirDeg != null && ` · ${compass(data.windDirDeg)}풍`}</span>
              <b>{fmt(data.windSpeedMs, "m/s")}</b>
            </div>
            <div>
              <span>최대순간풍속</span>
              <b>{fmt(data.gustMs, "m/s")}</b>
            </div>
            <div>
              <span>유속</span>
              <b>{fmt(data.currentSpeedMs, "m/s", 2)}</b>
            </div>
            <div>
              <span>수온 · 기온</span>
              <b>
                {fmt(data.waterTempC, "℃")} · {fmt(data.airTempC, "℃")}
              </b>
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}
