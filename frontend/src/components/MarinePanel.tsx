import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { MarineContext } from "../lib/types";
import { Panel } from "./Panel";

const POLL_MS = 5 * 60 * 1000; // 서버 캐시 TTL과 같은 주기

const DIRS = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
const compass = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const fmt = (v: number | null, unit: string, digits = 1) => (v == null ? "—" : `${v.toFixed(digits)} ${unit}`);
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const TREND = { RISING: "↑ 상승", FALLING: "↓ 하강", STEADY: "→ 정체" } as const;

/** 오른쪽 열: 국립해양조사원 부산 조위관측소 실측(조위·바람·유속). 시연 모드는 조회하지 않음. */
export function MarinePanel({ demo }: { demo: boolean }) {
  const [data, setData] = useState<MarineContext | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (demo) return;
    let alive = true;
    const load = () =>
      api
        .marine()
        .then((d) => alive && (setData(d), setError(null)))
        .catch((e: Error) => alive && setError(e.message));
    load();
    const t = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [demo]);

  const station = data ? `${data.station.name ?? "부산"} 조위관측소 (${data.station.code})` : "";
  return (
    <Panel
      title="부산항 해양 실측"
      at={data?.observedAt}
      loading={!demo && !data && !error}
      error={!data ? error : null}
      empty={demo && "시연 모드에서는 해양 실측 데이터를 조회하지 않습니다."}
      guide="marine"
    >
      {data && (
        <>
          <p className="pn-sub">
            실데이터 · 국립해양조사원 {station}
            {data.stale && " · 최신 조회 실패로 직전 값 표시"}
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
                {data.nextTide ? `${hhmm(data.nextTide.at)} · ${fmt(data.nextTide.levelCm, "cm", 0)}` : "—"}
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
