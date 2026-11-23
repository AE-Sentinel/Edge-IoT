import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { PeriodFilter, usePeriod } from "../components/PeriodFilter";
import { RiskStatus } from "../components/RiskStatus";
import { StackedColumns } from "../components/charts";
import { EventDetail, WORKFLOW_LABEL } from "./EventDetail";
import { Delta } from "./Statistics";
import {
  buckets,
  coverageStart,
  fmtDateTime,
  fmtMinutes,
  fmtRange,
  inRange,
  previousRange,
  summarize,
} from "../lib/stats";
import { useAbnormalEvents } from "../lib/useAbnormalEvents";
import type { EventWorkflowStatus } from "../lib/types";
import { RISK_LABEL, RISK_ORDER } from "../twin/palette";

const FLOW_ORDER: EventWorkflowStatus[] = ["NEW", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED", "FALSE_POSITIVE"];

/** 리포트: 기간 요약 1장. 인쇄 버튼은 브라우저 인쇄(PDF 저장 포함), 인쇄 시 화면 틀을 숨기고 밝은 화면으로 출력. */
export function Report() {
  const { events, loading, error } = useAbnormalEvents();
  const period = usePeriod("7d");
  const { range, berthId } = period;
  const [eventId, setEventId] = useState<string | null>(null);
  const berths = useMemo(() => [...new Set(events.map((e) => e.berthId).filter(Boolean))].sort(), [events]);
  const cur = useMemo(() => inRange(events, range, berthId), [events, range, berthId]);
  const prevRange = useMemo(() => previousRange(range), [range]);
  const prev = useMemo(() => inRange(events, prevRange, berthId), [events, prevRange, berthId]);
  const s = summarize(cur);
  const p = summarize(prev);
  const data = useMemo(() => buckets(cur, range), [cur, range]);
  const coverage = coverageStart(events, range);
  // 주요 이벤트: 위험 먼저, 같은 단계는 점수·최신 순 상위 10건
  const major = useMemo(
    () =>
      cur
        .slice()
        .sort(
          (a, b) =>
            RISK_ORDER[b.riskLevel] - RISK_ORDER[a.riskLevel] ||
            b.riskScore - a.riskScore ||
            Date.parse(b.occurredAt) - Date.parse(a.occurredAt),
        )
        .slice(0, 10),
    [cur],
  );
  const issued = useMemo(() => new Date(), [range, berthId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <div className="page-head no-print">
        <div>
          <h2>리포트</h2>
          <p>기간별 계류삭 위험 이벤트 요약을 인쇄하거나 PDF로 저장합니다.</p>
        </div>
        <button className="btn btn-accent" onClick={() => window.print()} disabled={loading}>
          <Printer size={18} aria-hidden />
          인쇄 · PDF 저장
        </button>
      </div>
      <div className="no-print">
        <PeriodFilter period={period} berths={berths} />
        {error && <div className="banner-danger">{error}</div>}
      </div>

      <article className={loading ? "card report is-loading" : "card report"} aria-label="리포트">
        <header className="rp-head">
          <h1>계류삭 위험 이벤트 리포트</h1>
          <p className="num">
            기간 {fmtRange(range)} · {berthId ? `${berthId} 선석` : "선석 전체"}
          </p>
          <p className="muted num">발행 {fmtDateTime(issued)} · AE-Sentinel 부산항 관제</p>
        </header>

        <div className="rp-kpis">
          <div className="rp-kpi">
            <span className="klabel">
              <RiskStatus risk="DANGER" label="위험 이벤트" />
            </span>
            <b className="hero">
              {s.danger.toLocaleString("ko-KR")}
              <small>건</small>
            </b>
            <Delta cur={s.danger} prev={p.danger} />
          </div>
          <div className="rp-kpi">
            <span className="klabel">
              <RiskStatus risk="CAUTION" label="주의 이벤트" />
            </span>
            <b className="hero">
              {s.caution.toLocaleString("ko-KR")}
              <small>건</small>
            </b>
            <Delta cur={s.caution} prev={p.caution} />
          </div>
        </div>

        <section className="rp-sec">
          <h2>위험 단계별 추이</h2>
          <StackedColumns data={data} height={240} caption="기간 내 주의·위험 이벤트 수" />
        </section>

        <section className="rp-sec">
          <h2>주요 이벤트</h2>
          {major.length === 0 ? (
            <p className="pn-empty">이 기간에 주의·위험 이벤트가 없습니다.</p>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>발생 시각</th>
                  <th>계류삭</th>
                  <th>선석</th>
                  <th>단계</th>
                  <th>조치 상태</th>
                  <th>담당</th>
                </tr>
              </thead>
              <tbody>
                {major.map((e) => (
                  <tr key={e.eventId}>
                    <td className="num">{fmtDateTime(new Date(e.occurredAt))}</td>
                    <td>
                      <button className="link-btn" onClick={() => setEventId(e.eventId)}>
                        {e.lineId}
                      </button>
                    </td>
                    <td>{e.berthId || "–"}</td>
                    <td>
                      <RiskStatus risk={e.riskLevel} label={`${RISK_LABEL[e.riskLevel]} ${e.riskScore.toFixed(2)}`} />
                    </td>
                    <td>{WORKFLOW_LABEL[e.workflowStatus ?? "NEW"]}</td>
                    <td>{e.handledBy || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="rp-sec">
          <h2>조치 현황</h2>
          <div className="rp-flow">
            {FLOW_ORDER.map((k) => (
              <div key={k}>
                <span className="klabel">{WORKFLOW_LABEL[k]}</span>
                <b className="num">{s.byWorkflow[k]}건</b>
              </div>
            ))}
            <div>
              <span className="klabel">평균 조치 소요 시간</span>
              <b className="num">{fmtMinutes(s.avgResolveMin)}</b>
            </div>
          </div>
          <p className="muted small">
            미조치(신규·확인·조치 중) {s.open}건. 평균 조치 소요 시간은 처리 완료 이벤트의 발생 시각부터 마지막 상태 변경 시각까지입니다.
          </p>
        </section>

        {coverage && (
          <p className="notice">
            최근 이벤트 200건 기준 집계입니다. {fmtDateTime(coverage)} 이전 이벤트는 포함되지 않습니다.
          </p>
        )}
      </article>

      {eventId && <EventDetail eventId={eventId} onClose={() => setEventId(null)} />}
    </div>
  );
}
