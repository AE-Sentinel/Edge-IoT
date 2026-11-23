import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Bucket } from "../lib/stats";

/* SVG 차트(의존성 없음). 마크 규격은 dataviz 기준:
   막대 두께 24px 이하, 데이터 끝 4px 둥근 모서리·기준선 쪽은 직각, 누적 구간 사이 2px 바탕색 간격,
   눈금선 1px 실선, 글자는 텍스트 토큰(시리즈 색 미사용). 색은 --chart-caution·--chart-danger(검사기 통과값). */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 0부터 max를 덮는 깔끔한 눈금(1·2·5 배수). */
function ticks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(6));
}

/** 위쪽만 둥근 막대(기준선 쪽 직각). */
function colPath(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

const SERIES = [
  { key: "danger", label: "위험", color: "var(--chart-danger)" },
  { key: "caution", label: "주의", color: "var(--chart-caution)" },
] as const;

export function Legend() {
  return (
    <div className="ch-legend" aria-hidden>
      {SERIES.map((s) => (
        <span key={s.key}>
          <i style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

/** 구간별 주의·위험 누적 세로 막대. 막대 hover·focus 시 툴팁, 아래에 표 보기 제공. */
export function StackedColumns({ data, height = 260, caption }: { data: Bucket[]; height?: number; caption: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const total = (b: Bucket) => b.caution + b.danger;
  const max = Math.max(0, ...data.map(total));
  const ys = ticks(max);
  const top = ys[ys.length - 1];
  const pad = { l: 40, r: 8, t: 12, b: 32 };
  const iw = Math.max(0, width - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const band = data.length ? iw / data.length : 0;
  const bw = Math.max(4, Math.min(24, band * 0.6));
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  // 라벨이 겹치지 않도록 x축 이름은 최소 48px 간격으로 표시
  const every = Math.max(1, Math.ceil(48 / Math.max(band, 1)));
  const empty = max === 0;
  const hb = hover != null ? data[hover] : null;

  return (
    <figure className="ch" aria-label={caption}>
      <Legend />
      <div className="ch-plot" ref={ref} style={{ height }} onPointerLeave={() => setHover(null)}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={caption}>
            {ys.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? "ch-base" : "ch-grid"} />
                <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="ch-tick">
                  {t.toLocaleString("ko-KR")}
                </text>
              </g>
            ))}
            {data.map((b, i) => {
              const cx = pad.l + band * i + band / 2;
              const x = cx - bw / 2;
              // 아래 주의, 위 위험. 구간 사이 2px 간격, 가장 위 구간만 둥근 끝
              const hc = b.caution ? (b.caution / top) * ih : 0;
              const hd = b.danger ? (b.danger / top) * ih : 0;
              const gap = hc && hd ? 2 : 0;
              const base = pad.t + ih;
              return (
                <g
                  key={b.key}
                  className={hover === i ? "ch-col on" : "ch-col"}
                  tabIndex={0}
                  role="img"
                  aria-label={`${b.title} 위험 ${b.danger}건, 주의 ${b.caution}건`}
                  onPointerEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                >
                  <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill="transparent" />
                  {hc > 0 && (
                    <path d={hd ? `M${x},${base}V${base - hc}H${x + bw}V${base}Z` : colPath(x, base - hc, bw, hc, 4)} fill="var(--chart-caution)" />
                  )}
                  {hd > 0 && <path d={colPath(x, base - hc - gap - hd, bw, hd, 4)} fill="var(--chart-danger)" />}
                  {i % every === 0 && (
                    <text x={cx} y={height - 10} textAnchor="middle" className="ch-tick">
                      {b.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {empty && <p className="ch-empty">이 기간에 주의·위험 이벤트가 없습니다.</p>}
        {hb && width > 0 && hover != null && (
          <div
            className="ch-tip"
            style={{
              left: Math.min(Math.max(pad.l + band * hover + band / 2, 90), width - 90),
              top: Math.max(0, y(total(hb)) - 8),
            }}
          >
            <span className="ch-tip-title">{hb.title}</span>
            {SERIES.map((s) => (
              <span key={s.key} className="ch-tip-row">
                <i style={{ background: s.color }} />
                <b>{hb[s.key]}건</b> {s.label}
              </span>
            ))}
          </div>
        )}
      </div>
      <TableView
        head={["구간", "위험", "주의", "합계"]}
        rows={data.map((b) => [b.title, `${b.danger}건`, `${b.caution}건`, `${total(b)}건`])}
      />
    </figure>
  );
}

/** 가로 막대(항목별 1개 값). 값은 막대 끝에 표시. */
export function HBars({ rows }: { rows: { key: string; label: ReactNode; value: number; color: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hb">
      {rows.map((r) => (
        <div key={r.key} className="hb-row">
          <span className="hb-label">{r.label}</span>
          <span className="hb-track">
            <i style={{ width: `${(r.value / max) * 100}%`, background: r.color }} />
          </span>
          <b className="hb-val num">{r.value.toLocaleString("ko-KR")}건</b>
        </div>
      ))}
    </div>
  );
}

export function TableView({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="ch-table no-print">
      <summary>표로 보기</summary>
      <table className="tbl">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
