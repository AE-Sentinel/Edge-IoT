import type { PortCalls } from "../lib/types";
import { Panel } from "./Panel";

const SHOWN = 8;
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    : "—";

/** 오른쪽 열: 해양수산부 Port-MIS 입출항 신고 기반 북항 재항 화물선. 센서 계류삭과 섞지 않음. */
export function PortCallsPanel({ data, error, demo }: { data: PortCalls | null; error: string | null; demo: boolean }) {
  const arrivals = data?.recent.filter((e) => e.event === "ARRIVAL").length ?? 0;
  const departures = data?.recent.filter((e) => e.event === "DEPARTURE").length ?? 0;
  return (
    <Panel
      title="북항 재항 선박"
      at={data?.fetchedAt}
      loading={!demo && !data && !error}
      error={!data ? error : null}
      empty={demo ? "시연 모드에서는 실제 입출항 데이터를 조회하지 않습니다." : data?.inPort.length === 0 && "재항 중인 화물선이 없습니다."}
      guide="port-calls"
    >
      {data && data.inPort.length > 0 && (
        <>
          <p className="pn-sub">
            실데이터 · 해양수산부 Port-MIS 입출항 신고 · 화물선 {data.inPort.length}척 · 최근 24시간 입항 {arrivals} · 출항{" "}
            {departures}
            {data.stale && " · 최신 조회 실패로 직전 값 표시"}
          </p>
          <ul className="pc-list">
            {data.inPort.slice(0, SHOWN).map((v) => (
              <li key={`${v.callSign}-${v.arrivedAt}`}>
                <b>{v.name}</b>
                <span className="pc-meta">
                  {v.type} · {v.nationality}
                  {v.grossTonnage != null && ` · ${v.grossTonnage.toLocaleString("ko-KR")}톤`}
                </span>
                <span className="pc-meta">
                  {v.berth} · 입항 {when(v.arrivedAt)}
                  {v.departureEta && ` · 출항 예정 ${when(v.departureEta)}`}
                </span>
              </li>
            ))}
          </ul>
          {data.inPort.length > SHOWN && <p className="pn-sub">외 {data.inPort.length - SHOWN}척</p>}
        </>
      )}
    </Panel>
  );
}
