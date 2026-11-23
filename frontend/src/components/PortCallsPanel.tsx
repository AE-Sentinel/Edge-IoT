import type { PortCalls, PortCallVessel } from "../lib/types";
import { BERTH_LABEL, BERTH_TONE } from "../lib/northPort";
import { Panel } from "./Panel";
import { CountUp } from "./CountUp";

const SHOWN = 8;
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    : "—";

/** 장기 계류 → 바람 노출 → 최근 입항 순: 점검이 필요한 선박이 먼저 보이게 함. */
const priority = (v: PortCallVessel) => (v.longStay ? 2 : 0) + (v.exposure?.high ? 1 : 0);

/** 오른쪽 열: 해양수산부 Port-MIS 입출항 신고 기반 북항 재항 화물선. 센서 계류삭과 섞지 않음. */
export function PortCallsPanel({
  data,
  error,
  demo,
  onRegister,
}: {
  data: PortCalls | null;
  error: string | null;
  demo: boolean;
  /** 관리 선박으로 접안 등록(트윈 카드 열기). 3D 장면을 쓰지 않는 키보드 사용자도 같은 흐름에 접근함. */
  onRegister?: (v: PortCalls["inPort"][number]) => void;
}) {
  const arrivals = data?.recent.filter((e) => e.event === "ARRIVAL").length ?? 0;
  const departures = data?.recent.filter((e) => e.event === "DEPARTURE").length ?? 0;
  const warnWind = data?.wind?.pilotage.status === "APPROACHING" || data?.wind?.pilotage.status === "EXCEEDED";
  const list = data ? [...data.inPort].sort((a, b) => priority(b) - priority(a)) : [];
  const longStay = list.filter((v) => v.longStay).length;
  return (
    <Panel
      title="북항 재항 선박"
      at={data?.fetchedAt}
      loading={!demo && !data && !error}
      error={!data ? error : null}
      empty={data?.inPort.length === 0 && "재항 중인 화물선이 없습니다."}
      guide="port-calls"
    >
      {data && list.length > 0 && (
        <>
          <p className="pn-sub">
            {data.sample ? "예시 데이터(시연 모드) · 실데이터 아님" : "실데이터 · 해양수산부 Port-MIS 입출항 신고"} · 화물선 <CountUp value={list.length} />척
            {longStay > 0 && (
              <>
                {" "}
                · 장기 계류 <CountUp value={longStay} />척
              </>
            )}{" "}
            · 최근 24시간 입항 <CountUp value={arrivals} /> · 출항 <CountUp value={departures} />
            {data.stale && " · 최신 조회 실패로 직전 값 표시"}
          </p>
          <ul className="pc-list">
            {list.slice(0, SHOWN).map((v) => (
              <li key={`${v.callSign}-${v.arrivedAt}`}>
                <b>{v.name}</b>
                <span className="pc-meta">
                  {v.type} · {v.nationality}
                  {v.grossTonnage != null && ` · ${v.grossTonnage.toLocaleString("ko-KR")}톤`}
                  {v.loaEstimateM != null && ` · 길이 약 ${v.loaEstimateM} m(총톤수 추정)`}
                </span>
                <span className="pc-meta">
                  {v.berth} · 입항 {when(v.arrivedAt)}
                  {v.hoursInPort != null && ` · 계류 ${Math.round(v.hoursInPort)}시간`}
                  {v.departureEta && ` · 출항 예정 ${when(v.departureEta)}`}
                </span>
                <span className="pc-tags">
                  {v.longStay && <span className="badge badge--CAUTION">장기 계류 · 계류삭 점검 권고</span>}
                  {warnWind && v.exposure?.high && (
                    <span className="badge badge--CAUTION">
                      횡풍 {v.exposure.beamMs} m/s{v.exposure.offBerth ? " · 이안 방향" : ""}
                    </span>
                  )}
                  <span
                    className={`badge badge--${BERTH_TONE[v.berthCheck.status]}`}
                    title={
                      v.berthCheck.requiredM
                        ? `필요 ${v.berthCheck.requiredM} m(LOA+1.5B, 추정) · 선석 ${v.berthCheck.berthM} m(부두 길이÷선석 수 평균)`
                        : "선석 제원 또는 총톤수 없음"
                    }
                  >
                    {BERTH_LABEL[v.berthCheck.status]}
                  </span>
                </span>
                {onRegister && (
                  <button className="btn-sm pc-register" onClick={() => onRegister(v)}>
                    접안 등록 · 계류삭 연결
                  </button>
                )}
              </li>
            ))}
          </ul>
          {list.length > SHOWN && <p className="pn-sub">외 {list.length - SHOWN}척</p>}
        </>
      )}
    </Panel>
  );
}
