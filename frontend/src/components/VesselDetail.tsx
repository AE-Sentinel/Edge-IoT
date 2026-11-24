import { useState } from "react";
import { BERTH_LABEL, BERTH_TONE } from "../lib/northPort";
import type { BerthCheck, LineStatus, RiskLevel, Vessel, VesselStatus } from "../lib/types";
import { effectiveRisk, isLineMonitoringActive } from "../twin/palette";

const RISK_COLOR: Record<RiskLevel, string> = {
  NORMAL: "var(--normal)",
  CAUTION: "var(--caution)",
  DANGER: "var(--danger)",
};
const RISK_LABEL: Record<RiskLevel, string> = { NORMAL: "정상", CAUTION: "주의", DANGER: "위험" };
const STATUS_LABEL: Record<VesselStatus, string> = {
  BERTHED: "접안",
  APPROACHING: "접근 중",
  DEPARTED: "출항",
};

/** Slide-over showing a vessel's particulars and its mooring lines. Clicking a
 *  line opens that line's latest sentinel (event) detail. */
export function VesselDetail({
  vessel,
  lines,
  onClose,
  onOpenLine,
  berth,
  onDepart,
}: {
  vessel: Vessel;
  lines: LineStatus[];
  onClose: () => void;
  onOpenLine: (line: LineStatus) => void;
  /** 선석 길이 적합성(LOA + 1.5B). 선석 제원이 없으면 UNKNOWN. */
  berth?: BerthCheck;
  /** 출항 처리(계류삭 해제 + DEPARTED). Port-MIS 출항 신고가 확인된 선박에만 표시. */
  onDepart?: () => Promise<void>;
}) {
  const vlines = lines.filter((l) => l.vesselId === vessel.vesselId);
  const [departing, setDeparting] = useState(false);
  const [departError, setDepartError] = useState<string | null>(null);
  const depart = async () => {
    setDeparting(true);
    setDepartError(null);
    try {
      await onDepart?.();
    } catch (e) {
      setDepartError(e instanceof Error ? e.message : "출항 처리에 실패했습니다.");
    } finally {
      setDeparting(false);
    }
  };

  return (
    <>
      <div className="slideover-backdrop" onClick={onClose} />
      <aside className="slideover" role="dialog" aria-modal="true">
        <div className="slideover-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <strong>{vessel.name}</strong>
            <span className="badge">{STATUS_LABEL[vessel.status]}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            ×
          </button>
        </div>
        <div className="slideover-body">
          {vessel.portMisDepartedAt && (
            <div className="vd-notice" role="status">
              <p>
                Port-MIS 출항 신고가 확인되었습니다({new Date(vessel.portMisDepartedAt).toLocaleString("ko-KR")}). 센서 계류삭을
                회수한 뒤 출항 처리하십시오. 출항 처리하면 계류삭이 선박에서 해제됩니다.
              </p>
              {onDepart && (
                <button className="btn btn-accent" onClick={depart} disabled={departing}>
                  {departing ? "처리 중" : "출항 처리"}
                </button>
              )}
              {departError && <p className="err">{departError}</p>}
            </div>
          )}
          <div>
            <div className="section-label">선박 정보</div>
            <div className="kv">
              <div>
                <span>IMO</span>
                <b>{vessel.imo || "–"}</b>
              </div>
              <div>
                <span>선종</span>
                <b>{vessel.vesselType || "–"}</b>
              </div>
              <div>
                <span>전장 (LOA)</span>
                <b>{vessel.lengthOverallM != null ? `${vessel.lengthOverallM} m` : "–"}</b>
              </div>
              <div>
                <span>선석 (Berth)</span>
                <b>{vessel.berthId || "–"}</b>
              </div>
              {berth && (
                <div title="도선중단 기준 6): 선석 길이가 LOA + 1.5B 미만이면 도선 중단 가능. 선석 길이는 부두 길이÷선석 수 평균">
                  <span>선석 길이 적합성</span>
                  <b>
                    <i className={`badge badge--${BERTH_TONE[berth.status]}`}>{BERTH_LABEL[berth.status]}</i>
                    {berth.requiredM != null && ` 필요 ${berth.requiredM} m · 선석 ${berth.berthM} m`}
                  </b>
                </div>
              )}
              {vessel.callSign && (
                <div title="Port-MIS 입출항 신고에서 등록한 선박">
                  <span>호출부호 · 국적</span>
                  <b>
                    {vessel.callSign} · {vessel.nationality || "–"}
                  </b>
                </div>
              )}
              {vessel.callSign && (
                <div>
                  <span>총톤수 · Port-MIS 입항</span>
                  <b>
                    {vessel.grossTonnage != null ? `${vessel.grossTonnage.toLocaleString("ko-KR")}톤` : "–"} ·{" "}
                    {vessel.portCallArrivedAt ? new Date(vessel.portCallArrivedAt).toLocaleString("ko-KR") : "–"}
                  </b>
                </div>
              )}
              <div>
                <span>위도</span>
                <b>{vessel.lat != null ? vessel.lat.toFixed(4) : "–"}</b>
              </div>
              <div>
                <span>경도</span>
                <b>{vessel.lon != null ? vessel.lon.toFixed(4) : "–"}</b>
              </div>
            </div>
          </div>

          <div>
            <div className="section-label">계류삭 · 연결 고리 센서 ({vlines.length})</div>
            <div className="rail">
              {vlines.map((l) => {
                const monitoringActive = isLineMonitoringActive(l);
                const risk = effectiveRisk(l);
                return (
                <button className="rail-item" key={l.lineId} onClick={() => onOpenLine(l)}>
                  <span className={`dot ${monitoringActive ? `dot--${risk}` : "dot--OFFLINE"}`} />
                  <span className="rail-id">{l.lineId}</span>
                  <span className="muted" style={{ fontSize: 14 }}>
                    {l.sensorMode === "DEVICE" ? l.sensorId : l.sensorMode === "VIRTUAL" ? "시연용" : "센서 미연동"}
                  </span>
                  <span className="badge" style={{ marginLeft: 2 }}>
                    {monitoringActive ? RISK_LABEL[risk] : "관제 대기"}
                  </span>
                  <span className="rail-bar">
                    <i
                      style={{
                        width: `${Math.round((monitoringActive ? l.riskScore : 0) * 100)}%`,
                        background: monitoringActive ? RISK_COLOR[risk] : "var(--offline)",
                      }}
                    />
                  </span>
                  <span className="rail-score">{monitoringActive ? l.riskScore.toFixed(2) : "—"}</span>
                </button>
                );
              })}
              {vlines.length === 0 && (
                <div className="muted">이 선박에 연결된 계류삭이 없습니다.</div>
              )}
            </div>
          </div>

          <div className="muted" style={{ fontSize: 14 }}>
            {vessel.vesselId} · 갱신 {vessel.updatedAt}
          </div>
        </div>
      </aside>
    </>
  );
}
