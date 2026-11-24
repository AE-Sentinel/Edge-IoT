import { NavLink } from "react-router-dom";
import type { PortCalls, PortCallVessel } from "../lib/types";
import { BERTH_LABEL } from "../lib/northPort";
import { Panel } from "./Panel";
import { Skeleton, slowNote, useElapsed } from "./Skeleton";
import { CountUp } from "./CountUp";

const ATTENTION_SHOWN = 3;

/** 점검이 필요한 이유 한 가지(장기 계류 → 횡풍 노출 → 선석 길이 미달·여유 부족). 없으면 null. */
function attention(v: PortCallVessel, warnWind: boolean): string | null {
  if (v.longStay) return `장기 계류 ${Math.round(v.hoursInPort ?? 0)}시간`;
  if (warnWind && v.exposure?.high) return `횡풍 ${v.exposure.beamMs} m/s`;
  if (v.berthCheck.status === "FAIL" || v.berthCheck.status === "MARGINAL") return BERTH_LABEL[v.berthCheck.status];
  return null;
}

/** 오른쪽 열 요약: 재항 화물선 수와 점검이 필요한 선박 최대 3척. 전체 목록은 입출항 탭, 상세는 선박 모달. */
export function PortCallsPanel({
  data,
  error,
  demo,
  onOpen,
}: {
  data: PortCalls | null;
  error: string | null;
  demo: boolean;
  /** 선박 정보 모달 열기. */
  onOpen?: (v: PortCallVessel) => void;
}) {
  const arrivals = data?.recent.filter((e) => e.event === "ARRIVAL").length ?? 0;
  const departures = data?.recent.filter((e) => e.event === "DEPARTURE").length ?? 0;
  const warnWind = data?.wind?.pilotage.status === "APPROACHING" || data?.wind?.pilotage.status === "EXCEEDED";
  const list = data?.inPort ?? [];
  const waited = useElapsed(!demo && !data && !error);
  const flagged = list.flatMap((v) => {
    const why = attention(v, warnWind);
    return why ? [{ v, why }] : [];
  });
  return (
    <Panel
      title="북항 재항 선박"
      at={data?.fetchedAt}
      loading={!demo && !data && !error}
      error={!data ? error : null}
      empty={data?.inPort.length === 0 && "재항 중인 화물선이 없습니다."}
      actions={!demo && <NavLink to="/calls" className="pn-link">전체 보기</NavLink>}
      guide="port-calls"
      skeleton={<Skeleton variant="summary" note={slowNote(waited, "Port-MIS 입출항 신고 14일치")} />}
    >
      {data && list.length > 0 && (
        <>
          <p className="pc-summary">
            화물선 <b><CountUp value={list.length} /></b>척 · 점검 필요 <b><CountUp value={flagged.length} /></b>척 · 24시간 입항{" "}
            <CountUp value={arrivals} /> · 출항 <CountUp value={departures} />
          </p>
          <p className="pn-sub">
            {data.sample ? "예시 데이터(시연 모드) · 실데이터 아님" : "실데이터 · 해양수산부 Port-MIS 입출항 신고"}
            {data.stale && " · 최신 조회 실패로 직전 값 표시"}
          </p>
          {flagged.length > 0 && (
            <ul className="pc-flags">
              {flagged.slice(0, ATTENTION_SHOWN).map(({ v, why }) => (
                <li key={`${v.callSign}-${v.arrivedAt}`}>
                  <button className="pc-flag" onClick={() => onOpen?.(v)} disabled={!onOpen}>
                    <span className="pc-flag-name">{v.name}</span>
                    <span className="pc-flag-why">{why}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {flagged.length > ATTENTION_SHOWN && <p className="pn-sub">외 {flagged.length - ATTENTION_SHOWN}척은 입출항 탭에서 확인하십시오.</p>}
        </>
      )}
    </Panel>
  );
}
