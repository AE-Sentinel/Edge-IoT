import { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { PeriodFilter, usePeriod } from "../components/PeriodFilter";
import { RiskStatus } from "../components/RiskStatus";
import { HBars, StackedColumns } from "../components/charts";
import { CountUp } from "../components/CountUp";
import {
  buckets,
  coverageStart,
  fmtDateTime,
  fmtMinutes,
  inRange,
  previousRange,
  ranking,
  summarize,
  type RankRow,
} from "../lib/stats";
import { useAbnormalEvents } from "../lib/useAbnormalEvents";

/** 증감: 이벤트·소요 시간은 늘면 나쁨(위험 색), 줄면 좋음(정상 색). 아이콘 + 글자로 표시. */
export function Delta({ cur, prev, unit = "건", fmt }: { cur: number | null; prev: number | null; unit?: string; fmt?: (v: number) => string }) {
  if (cur == null || prev == null) return <span className="delta">이전 기간 비교 불가</span>;
  const d = cur - prev;
  const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
  const text = fmt ? fmt(Math.abs(d)) : `${Math.abs(Math.round(d)).toLocaleString("ko-KR")}${unit}`;
  return (
    <span className={`delta ${d > 0 ? "up" : d < 0 ? "down" : ""}`}>
      <Icon size={16} aria-hidden />
      {d === 0 ? "이전 기간과 같음" : `이전 기간 대비 ${text} ${d > 0 ? "증가" : "감소"}`}
    </span>
  );
}

function RankTable({ title, rows }: { title: string; rows: RankRow[] }) {
  return (
    <div>
      <h3 className="rank-title">{title}</h3>
      {rows.length === 0 ? (
        <p className="pn-empty">해당 기간 이벤트가 없습니다.</p>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>순위</th>
              <th>이름</th>
              <th className="r">전체</th>
              <th className="r">위험</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.name}>
                <td className="num">{i + 1}</td>
                <td>{r.name}</td>
                <td className="r num">{r.total}건</td>
                <td className="r num">{r.danger}건</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** 통계: 기간·선석 필터 → 개요(KPI 4개, 직전 기간 대비) → 추이 → 위험 단계 분포·상위 5. */
export function Statistics() {
  const { events, loading, error, at } = useAbnormalEvents();
  const period = usePeriod("7d");
  const { range, berthId } = period;
  const berths = useMemo(() => [...new Set(events.map((e) => e.berthId).filter(Boolean))].sort(), [events]);
  const cur = useMemo(() => inRange(events, range, berthId), [events, range, berthId]);
  const prevRange = useMemo(() => previousRange(range), [range]);
  const prev = useMemo(() => inRange(events, prevRange, berthId), [events, prevRange, berthId]);
  const s = summarize(cur);
  const p = summarize(prev);
  const data = useMemo(() => buckets(cur, range), [cur, range]);
  const coverage = coverageStart(events, prevRange);
  const hourly = +range.to - +range.from <= 86_400_000;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>통계</h2>
          <p>주의·위험 이벤트를 기간과 선석별로 집계합니다.</p>
        </div>
        {at && <span className="muted num">기준 {fmtDateTime(new Date(at))}</span>}
      </div>

      <PeriodFilter period={period} berths={berths} />
      {error && <div className="banner-danger">{error}</div>}
      {coverage && (
        <p className="notice">
          최근 이벤트 200건만 받아 집계합니다. {fmtDateTime(coverage)} 이전 이벤트는 이 화면 수치에 포함되지 않습니다.
        </p>
      )}

      <div className={loading ? "stats is-loading" : "stats"}>
        <section className="card overview" aria-label="개요">
          <h2>개요</h2>
          <div className="ov-grid">
            <div className="ov">
              <span className="klabel">전체 이벤트</span>
              <b className="kval">
                <CountUp value={s.total} />
                <small>건</small>
              </b>
              <Delta cur={s.total} prev={p.total} />
            </div>
            <div className="ov">
              <span className="klabel">
                <RiskStatus risk="DANGER" />
              </span>
              <b className="kval">
                <CountUp value={s.danger} />
                <small>건</small>
              </b>
              <Delta cur={s.danger} prev={p.danger} />
            </div>
            <div className="ov">
              <span className="klabel">
                <RiskStatus risk="CAUTION" />
              </span>
              <b className="kval">
                <CountUp value={s.caution} />
                <small>건</small>
              </b>
              <Delta cur={s.caution} prev={p.caution} />
            </div>
            <div className="ov">
              <span className="klabel">평균 조치 소요 시간</span>
              <b className="kval">{fmtMinutes(s.avgResolveMin)}</b>
              <Delta cur={s.avgResolveMin} prev={p.avgResolveMin} fmt={fmtMinutes} />
            </div>
          </div>
        </section>

        <section className="card" aria-label="이벤트 추이">
          <div className="sec-head">
            <div>
              <h2>{hourly ? "시간별 이벤트" : "일별 이벤트"}</h2>
              <p className="sec-value">
                <b className="num">{s.total.toLocaleString("ko-KR")}</b>건
              </p>
            </div>
          </div>
          <StackedColumns data={data} caption={`${hourly ? "시간별" : "일별"} 주의·위험 이벤트 수`} />
        </section>

        <div className="stats-2">
          <section className="card" aria-label="위험 단계 분포">
            <h2>위험 단계 분포</h2>
            <HBars
              rows={[
                { key: "DANGER", label: <RiskStatus risk="DANGER" />, value: s.danger, color: "var(--chart-danger)" },
                { key: "CAUTION", label: <RiskStatus risk="CAUTION" />, value: s.caution, color: "var(--chart-caution)" },
              ]}
            />
            <p className="muted small">
              조치 완료 {s.resolved}건 · 미조치 {s.open}건 · 오탐 {s.byWorkflow.FALSE_POSITIVE}건
            </p>
          </section>
          <section className="card" aria-label="상위 5">
            <h2>이벤트 상위 5</h2>
            <div className="rank-grid">
              <RankTable title="선석" rows={ranking(cur, "berthId")} />
              <RankTable title="계류삭" rows={ranking(cur, "lineId")} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
