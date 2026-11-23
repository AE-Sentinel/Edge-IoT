import type { EventRecord, EventWorkflowStatus } from "./types";

/* 통계·리포트 공용 집계. 이벤트 API는 기간 조회가 없고 최대 200건이라 최신 주의·위험 200건을 받아 화면에서 집계.
   shortcut: 기간 안 이벤트가 200건을 초과하면 오래된 부분이 누락됨(coverage로 표시), 서버 집계 API가 추가되면 교체 */

export const EVENT_FETCH_LIMIT = 200;

export type Preset = "today" | "7d" | "30d" | "custom";
export interface Range {
  from: Date;
  to: Date;
}

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** 기간: 오늘 0시부터 지금까지, 또는 오늘을 포함한 최근 N일. 직접 선택은 시작일 0시 ~ 종료일 24시. */
export function presetRange(preset: Preset, now: Date, custom?: { from: string; to: string }): Range {
  if (preset === "custom" && custom?.from && custom?.to) {
    const [a, b] = [new Date(`${custom.from}T00:00:00`), new Date(`${custom.to}T00:00:00`)].sort((x, y) => +x - +y);
    return { from: a, to: new Date(+b + DAY) };
  }
  const days = preset === "30d" ? 30 : preset === "7d" ? 7 : 1;
  return { from: new Date(+startOfDay(now) - (days - 1) * DAY), to: now };
}

/** 같은 길이의 직전 기간(증감 비교용). */
export function previousRange(r: Range): Range {
  const len = +r.to - +r.from;
  return { from: new Date(+r.from - len), to: new Date(+r.from) };
}

export function inRange(events: EventRecord[], r: Range, berthId = ""): EventRecord[] {
  return events.filter((e) => {
    const t = Date.parse(e.occurredAt);
    return t >= +r.from && t < +r.to && (!berthId || e.berthId === berthId);
  });
}

export interface Summary {
  total: number;
  caution: number;
  danger: number;
  resolved: number;
  open: number;
  /** 조치 완료 이벤트의 평균 소요 시간(분). 완료 건이 없으면 null. */
  avgResolveMin: number | null;
  byWorkflow: Record<EventWorkflowStatus, number>;
}

export function summarize(events: EventRecord[]): Summary {
  const byWorkflow: Record<EventWorkflowStatus, number> = {
    NEW: 0,
    ACKNOWLEDGED: 0,
    IN_PROGRESS: 0,
    RESOLVED: 0,
    FALSE_POSITIVE: 0,
  };
  let caution = 0;
  let danger = 0;
  const durations: number[] = [];
  for (const e of events) {
    if (e.riskLevel === "DANGER") danger += 1;
    else if (e.riskLevel === "CAUTION") caution += 1;
    const wf = e.workflowStatus ?? "NEW";
    byWorkflow[wf] += 1;
    if (wf === "RESOLVED" && e.workflowUpdatedAt) {
      const min = (Date.parse(e.workflowUpdatedAt) - Date.parse(e.occurredAt)) / 60_000;
      if (Number.isFinite(min) && min >= 0) durations.push(min);
    }
  }
  return {
    total: events.length,
    caution,
    danger,
    resolved: byWorkflow.RESOLVED,
    open: byWorkflow.NEW + byWorkflow.ACKNOWLEDGED + byWorkflow.IN_PROGRESS,
    avgResolveMin: durations.length ? durations.reduce((s, x) => s + x, 0) / durations.length : null,
    byWorkflow,
  };
}

export interface Bucket {
  key: string;
  label: string;
  /** 표·툴팁용 전체 표기 */
  title: string;
  caution: number;
  danger: number;
}

/** 하루 이하 기간은 1시간, 그보다 길면 1일 단위 구간. 빈 구간도 0으로 포함. */
export function buckets(events: EventRecord[], r: Range): Bucket[] {
  const hourly = +r.to - +r.from <= DAY;
  const out: Bucket[] = [];
  const index = new Map<string, Bucket>();
  const p = (n: number) => String(n).padStart(2, "0");
  const keyOf = (d: Date) =>
    hourly ? `${d.getMonth()}-${d.getDate()}-${d.getHours()}` : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const step = hourly ? 3_600_000 : DAY;
  const first = hourly
    ? new Date(r.from.getFullYear(), r.from.getMonth(), r.from.getDate(), r.from.getHours())
    : startOfDay(r.from);
  for (let t = +first; t < +r.to; t += step) {
    const d = new Date(t);
    const b: Bucket = {
      key: keyOf(d),
      label: hourly ? `${d.getHours()}시` : `${d.getMonth() + 1}.${d.getDate()}`,
      title: hourly
        ? `${d.getMonth() + 1}월 ${d.getDate()}일 ${p(d.getHours())}:00`
        : `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`,
      caution: 0,
      danger: 0,
    };
    out.push(b);
    index.set(b.key, b);
  }
  for (const e of events) {
    const b = index.get(keyOf(new Date(e.occurredAt)));
    if (!b) continue;
    if (e.riskLevel === "DANGER") b.danger += 1;
    else if (e.riskLevel === "CAUTION") b.caution += 1;
  }
  return out;
}

export interface RankRow {
  name: string;
  total: number;
  danger: number;
}

/** 선석·계류삭별 상위 N(전체 건수, 같으면 위험 건수 순). */
export function ranking(events: EventRecord[], key: "berthId" | "lineId", n = 5): RankRow[] {
  const m = new Map<string, RankRow>();
  for (const e of events) {
    const name = e[key] || "미지정";
    const row = m.get(name) ?? { name, total: 0, danger: 0 };
    row.total += 1;
    if (e.riskLevel === "DANGER") row.danger += 1;
    m.set(name, row);
  }
  return [...m.values()].sort((a, b) => b.total - a.total || b.danger - a.danger || a.name.localeCompare(b.name)).slice(0, n);
}

/** 받은 목록이 상한에 걸려 기간 시작 이전까지 덮지 못하면, 집계가 시작되는 시각을 반환. */
export function coverageStart(events: EventRecord[], r: Range): Date | null {
  if (events.length < EVENT_FETCH_LIMIT) return null;
  const oldest = Math.min(...events.map((e) => Date.parse(e.occurredAt)));
  return oldest > +r.from ? new Date(oldest) : null;
}

export function fmtDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtRange(r: Range): string {
  return `${fmtDateTime(r.from)} ~ ${fmtDateTime(r.to)}`;
}

export function fmtMinutes(min: number | null): string {
  if (min == null) return "–";
  if (min < 60) return `${Math.round(min)}분`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}
