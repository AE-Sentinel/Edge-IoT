import { useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { CountUp } from "../components/CountUp";
import { Panel } from "../components/Panel";
import { Skeleton, slowNote, useElapsed } from "../components/Skeleton";
import { PortCallModal, when } from "../components/PortCallModal";
import { BERTH_LABEL, BERTH_TONE, usePortCalls } from "../lib/northPort";
import { registeredVessel } from "../lib/realVesselMooring";
import type { LiveData, PortCallVessel, Vessel } from "../lib/types";

type Filter = "all" | "longStay" | "berth" | "wind";
type Sort = "arrived" | "stay" | "gt";
const FILTERS: [Filter, string][] = [
  ["all", "전체"],
  ["longStay", "장기 계류"],
  ["berth", "선석 길이 문제"],
  ["wind", "횡풍 노출"],
];
const SORTS: [Sort, string][] = [
  ["arrived", "입항 최신순"],
  ["stay", "계류 시간순"],
  ["gt", "총톤수순"],
];

const mooringLabel = (reg: Vessel | undefined) =>
  !reg ? "계류 대기(다음 동기화)" : reg.source === "PORT_MIS" ? "자동 계류 · 센서 없음" : "관리 선박";

/** 입출항 탭: 북항 재항 화물선 전체(Port-MIS 입출항 신고)와 최근 24시간 입출항. 행을 누르면 선박 모달. */
export function PortCallsPage() {
  const { data, error } = usePortCalls(false);
  const { vessels } = useOutletContext<LiveData>();
  const navigate = useNavigate();
  const waited = useElapsed(!data && !error);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("arrived");
  const [open, setOpen] = useState<PortCallVessel | null>(null);
  const warnWind = data?.wind?.pilotage.status === "APPROACHING" || data?.wind?.pilotage.status === "EXCEEDED";

  const rows = useMemo(() => {
    const keep = (v: PortCallVessel) =>
      filter === "all" ||
      (filter === "longStay" && !!v.longStay) ||
      (filter === "berth" && (v.berthCheck.status === "FAIL" || v.berthCheck.status === "MARGINAL")) ||
      (filter === "wind" && !!v.exposure?.high);
    const key = (v: PortCallVessel) =>
      sort === "stay" ? v.hoursInPort ?? 0 : sort === "gt" ? v.grossTonnage ?? 0 : Date.parse(v.arrivedAt ?? "") || 0;
    return (data?.inPort ?? []).filter(keep).sort((a, b) => key(b) - key(a));
  }, [data, filter, sort]);
  // 계류된(관리 선박으로 등록된) 선박은 대시보드에서 그 선박을 선택하고, 아니면 정보 모달
  const openRow = (v: PortCallVessel) => {
    const reg = registeredVessel(v, vessels);
    if (reg) navigate(`/?vessel=${encodeURIComponent(reg.vesselId)}`);
    else setOpen(v);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>입출항</h2>
          <p>
            해양수산부 Port-MIS 입출항 신고로 북항 화물 부두에 머무는 화물선을 표시합니다. 재항 선박은 10분마다 센서 없는 계류삭으로 자동
            계류되며, 선박을 누르면 대시보드에서 그 선박을 선택합니다.
          </p>
        </div>
      </div>
      <div className="filters period">
        <div className="seg" role="group" aria-label="구분">
          {FILTERS.map(([f, label]) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {label}
            </button>
          ))}
        </div>
        <label className="pc-sort">
          정렬
          <select className="input-light" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([s, label]) => (
              <option key={s} value={s}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Panel
        title={
          <>
            재항 화물선 <CountUp value={rows.length} />척
          </>
        }
        at={data?.fetchedAt}
        loading={!data && !error}
        skeleton={<Skeleton variant="table" cols={9} count={6} note={slowNote(waited, "해양수산부 Port-MIS 입출항 신고 14일치")} />}
        error={!data ? error : null}
        empty={!!data && rows.length === 0 && "조건에 맞는 선박이 없습니다."}
      >
        {data?.stale && <p className="pn-sub">최신 조회에 실패해 직전 값을 표시합니다.</p>}
        {rows.length > 0 && (
          <table className="tbl pc-tbl">
            <thead>
              <tr>
                <th>선박</th>
                <th>선종 · 국적</th>
                <th className="num">총톤수</th>
                <th>계선시설</th>
                <th>입항</th>
                <th className="num">계류</th>
                <th>출항 예정</th>
                <th>계류</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={`${v.callSign}-${v.arrivedAt}`} onClick={() => openRow(v)}>
                  <td>
                    <button className="pc-name" onClick={(e) => (e.stopPropagation(), openRow(v))}>
                      {v.name}
                    </button>
                  </td>
                  <td>
                    {v.type} · {v.nationality}
                  </td>
                  <td className="num">{v.grossTonnage != null ? v.grossTonnage.toLocaleString("ko-KR") : "—"}</td>
                  <td>{v.berth}</td>
                  <td className="num">{when(v.arrivedAt)}</td>
                  <td className="num">{v.hoursInPort != null ? `${Math.round(v.hoursInPort)}시간` : "—"}</td>
                  <td className="num">{when(v.departureEta)}</td>
                  <td>{mooringLabel(registeredVessel(v, vessels))}</td>
                  <td className="pc-badges">
                    {v.longStay && <i className="badge badge--CAUTION">장기 계류</i>}
                    {warnWind && v.exposure?.high && <i className="badge badge--CAUTION">횡풍 {v.exposure.beamMs} m/s</i>}
                    <i className={`badge badge--${BERTH_TONE[v.berthCheck.status]}`}>{BERTH_LABEL[v.berthCheck.status]}</i>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel title="최근 24시간 입출항" at={data?.fetchedAt} empty={!!data && data.recent.length === 0 && "최근 24시간 입출항이 없습니다."}>
        {data && data.recent.length > 0 && (
          <table className="tbl">
            <thead>
              <tr>
                <th>시각</th>
                <th>구분</th>
                <th>선박</th>
                <th>계선시설</th>
              </tr>
            </thead>
            <tbody>
              {data.recent.map((e, i) => (
                <tr key={`${e.callSign}-${e.at}-${i}`}>
                  <td className="num">{when(e.at)}</td>
                  <td>{e.event === "ARRIVAL" ? "입항" : "출항"}</td>
                  <td>{e.name}</td>
                  <td>{e.berth}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {open && (
        <PortCallModal
          port={open}
          sample={!!data?.sample}
          onClose={() => setOpen(null)}
          onRegister={() => navigate(`/?register=${encodeURIComponent(open.callSign)}`)}
        />
      )}
    </div>
  );
}
