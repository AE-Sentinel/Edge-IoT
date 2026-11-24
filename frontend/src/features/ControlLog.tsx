import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, Play } from "lucide-react";
import { api } from "../lib/api";
import type { PortLog, PortLogEntry, PortLogKind } from "../lib/types";
import { Panel } from "../components/Panel";
import { Skeleton, slowNote, useElapsed } from "../components/Skeleton";

const PERIODS = [
  { hours: 24, label: "24시간" },
  { hours: 72, label: "3일" },
  { hours: 168, label: "7일" },
  { hours: 336, label: "14일" },
];
const KIND_LABEL: Record<PortLogKind, string> = {
  PORT_ARRIVAL: "입항",
  PORT_DEPARTURE: "출항",
  RISK_EVENT: "위험 판정",
  ALERT: "경보 발송",
  VESSEL_STATUS: "선박 상태",
  WIND_THRESHOLD: "도선 풍속 기준",
};
const SOURCE_LABEL: Record<PortLogEntry["source"], string> = {
  PORT_MIS: "Port-MIS 입출항 신고",
  SENSOR: "계류삭 센서",
  ALERT: "경보",
  MANAGED: "관리 선박",
  KHOA: "국립해양조사원 실측",
};
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

function toCsv(entries: PortLogEntry[]): string {
  const cell = (v: string | number | undefined | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = entries.map((e) => [fmt(e.at), KIND_LABEL[e.kind], SOURCE_LABEL[e.source], e.title, e.detail].map(cell).join(","));
  return "﻿" + ["시각,구분,출처,내용,상세", ...rows].join("\r\n"); // BOM: Excel에서 한글이 깨지지 않게 함
}

/** 관제일지: 입출항 신고·위험 판정·경보·선박 상태·도선 풍속 기준 변화를 시간순으로 자동 기록. */
export function ControlLog() {
  const navigate = useNavigate();
  const [hours, setHours] = useState(24);
  const [kinds, setKinds] = useState<Set<PortLogKind>>(new Set(Object.keys(KIND_LABEL) as PortLogKind[]));
  const [log, setLog] = useState<PortLog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState(() => ({ from: "", to: "" }));
  const waited = useElapsed(!log && !error);

  useEffect(() => {
    const to = new Date();
    const from = new Date(+to - hours * 3_600_000);
    const r = { from: from.toISOString(), to: to.toISOString() };
    setRange(r);
    setLog(null);
    setError(null);
    let alive = true;
    api
      .portLog(r.from, r.to)
      .then((d) => alive && setLog(d))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [hours]);

  const shown = useMemo(() => (log?.entries ?? []).filter((e) => kinds.has(e.kind)), [log, kinds]);
  const toggle = (k: PortLogKind) =>
    setKinds((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(shown)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `관제일지_${range.from.slice(0, 10)}_${range.to.slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>관제일지</h2>
          <p>입출항 신고, 계류삭 위험 판정, 경보 발송, 선박 상태, 도선 풍속 기준 변화를 자동으로 기록합니다. 최대 14일입니다.</p>
        </div>
      </div>
      <div className="filters period">
        <div className="seg" role="group" aria-label="기간">
          {PERIODS.map((p) => (
            <button key={p.hours} aria-pressed={hours === p.hours} onClick={() => setHours(p.hours)}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="구분">
          {(Object.keys(KIND_LABEL) as PortLogKind[]).map((k) => (
            <button key={k} aria-pressed={kinds.has(k)} onClick={() => toggle(k)}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>
      <Panel
        title={`기록 ${shown.length}건`}
        at={log?.generatedAt}
        loading={!log && !error}
        skeleton={<Skeleton variant="table" count={8} note={slowNote(waited, "Port-MIS 입출항 신고 14일치, 해양 실측, 위험 판정·경보 기록")} />}
        error={error}
        empty={!!log && shown.length === 0 && "기간 안에 기록이 없습니다."}
        actions={
          <>
            <button className="btn-sm" onClick={() => navigate(`/?replay=${encodeURIComponent(`${range.from}~${range.to}`)}`)} disabled={!shown.length}>
              <Play size={16} aria-hidden /> 트윈에서 재생
            </button>
            <button className="btn-sm" onClick={download} disabled={!shown.length}>
              <Download size={16} aria-hidden /> CSV 내보내기
            </button>
          </>
        }
      >
        {log && log.unavailable.length > 0 && (
          <p className="pn-sub">
            일부 출처를 조회하지 못해 제외했습니다: {log.unavailable.map((u) => (u === "portCalls" ? "Port-MIS" : "해양 실측")).join(", ")}
          </p>
        )}
        {log?.truncated && <p className="pn-sub">기록이 많아 최근 1,000건만 표시합니다.</p>}
        {shown.length > 0 && (
          <table className="tbl log-tbl">
            <thead>
              <tr>
                <th>시각</th>
                <th>구분</th>
                <th>내용</th>
                <th>출처</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e, i) => (
                <tr key={`${e.at}-${i}`}>
                  <td className="num">{fmt(e.at)}</td>
                  <td>
                    <span className={`badge badge--${e.riskLevel ?? (e.kind === "WIND_THRESHOLD" && e.status !== "NORMAL" ? "CAUTION" : "OFFLINE")}`}>
                      {KIND_LABEL[e.kind]}
                    </span>
                  </td>
                  <td>
                    <b>{e.title}</b>
                    <span className="log-detail">{e.detail}</span>
                  </td>
                  <td className="muted">{SOURCE_LABEL[e.source]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
