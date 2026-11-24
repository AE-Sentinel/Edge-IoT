import { Skel } from "../components/Skeleton";
import { lineName } from "../lib/realVesselMooring";
import { useMemo } from "react";
import { NavLink } from "react-router-dom";
import { Siren } from "lucide-react";
import type {
  EventRecord,
  GuidanceSnapshot,
  LineStatus,
  LiveSensorReading,
  MarineContext,
  RiskLevel,
  Vessel,
} from "../lib/types";
import { compass, PILOTAGE_LABEL, PILOTAGE_SCOPE_NOTE, PILOTAGE_TONE } from "../lib/northPort";
import { AssistantChat } from "../components/AssistantChat";
import { CountUp } from "../components/CountUp";
import { Panel } from "../components/Panel";
import { RiskStatus } from "../components/RiskStatus";
import { WORKFLOW_LABEL } from "../features/EventDetail";
import { effectiveRisk, isLineMonitoringActive, RISK_LABEL, RISK_ORDER } from "./palette";
import { snapbackRadius, type TwinLayout } from "./layout";

/* 대시보드 HUD: 3D 장면 위 오버레이(경보 배너·범례·시계)와 오른쪽 열 패널(KPI·AI 대응 가이드·계류삭·최근 이벤트).
   상태 색은 CSS 토큰(--normal·--caution·--danger)을 써서 밝은·어두운 화면을 모두 따른다. */

const riskVar = (r: RiskLevel) => `var(--${r.toLowerCase()})`;

function fmtClock(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
function fmtDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/** Tiny mouse glyph with one control lit (left button or scroll wheel). */
function MouseGlyph({ part }: { part: "left" | "wheel" }) {
  const lit = "var(--danger)";
  return (
    <svg width="15" height="21" viewBox="0 0 15 21" fill="none" aria-hidden="true" style={{ flex: "none" }}>
      <rect x="1" y="1" width="13" height="19" rx="6.3" stroke="currentColor" strokeWidth="1.2" />
      <line x1="7.5" y1="1.4" x2="7.5" y2="8" stroke="currentColor" strokeWidth="1" opacity="0.55" />
      {part === "left" && <path d="M7 2 L7 7.6 L2.4 7.6 L2.4 5 Q2.4 2.4 5.4 2 Z" fill={lit} opacity="0.92" />}
      <rect
        x="6.3"
        y="3.6"
        width="2.4"
        height="4.2"
        rx="1.2"
        fill={part === "wheel" ? lit : "currentColor"}
        opacity={part === "wheel" ? 1 : 0.5}
      />
    </svg>
  );
}

function ControlHint({ part, extra, label }: { part: "left" | "wheel"; extra?: string; label: string }) {
  return (
    <span className="twin-hint">
      <MouseGlyph part={part} />
      {extra && <span className="twin-hint-mark">{extra}</span>}
      {label}
    </span>
  );
}

export const sortLines = (a: LineStatus, b: LineStatus) =>
  Number(isLineMonitoringActive(b)) - Number(isLineMonitoringActive(a)) ||
  RISK_ORDER[effectiveRisk(b)] - RISK_ORDER[effectiveRisk(a)] ||
  b.riskScore - a.riskScore;

export function LineRow({
  line,
  reading,
  bollardId,
  onClick,
}: {
  line: LineStatus;
  reading?: LiveSensorReading;
  bollardId?: string;
  onClick: () => void;
}) {
  const monitoringActive = isLineMonitoringActive(line);
  const risk = effectiveRisk(line);
  const score = monitoringActive ? line.riskScore : null;
  const readingAgeSeconds = reading
    ? Math.max(0, Math.floor((Date.now() - Date.parse(reading.receivedAt)) / 1000))
    : null;
  const ageLabel = readingAgeSeconds == null
    ? null
    : readingAgeSeconds < 5
      ? "방금"
      : readingAgeSeconds < 60
        ? `${readingAgeSeconds}초 전`
        : `${Math.floor(readingAgeSeconds / 60)}분 전`;
  const sensorLabel = line.sensorMode === "DEVICE" && !line.deviceOnline
    ? "0.0 Hz · 오프라인"
    : reading
      ? `${reading.freqHz.toFixed(1)} Hz · ${ageLabel}`
      : line.deviceOnline
        ? "온라인 · 값 대기"
        : "수신 대기";
  return (
    <button
      className="ln-row"
      onClick={onClick}
      title={`${line.lineId} · ${sensorLabel} · ${score == null ? `마지막 판정 ${RISK_LABEL[line.riskLevel]} ${line.riskScore.toFixed(2)}` : `위험점수 ${score.toFixed(2)}`}`}
    >
      <span className="ln-main">
        <b>{lineName(line.lineId, true)}</b>
        <span className="ln-bollard">{bollardId ?? "–"}</span>
      </span>
      <RiskStatus
        risk={risk}
        active={monitoringActive}
        label={score == null ? undefined : `${RISK_LABEL[risk]} ${score.toFixed(2)}`}
      />
      <span
        key={reading?.eventId ?? (line.deviceOnline ? "online" : "offline")}
        className={`ln-sensor ${readingAgeSeconds != null && readingAgeSeconds < 5 ? "is-fresh" : ""}`}
      >
        <i className={`ln-sensor-dot ${line.deviceOnline ? "is-online" : ""}`} aria-hidden />
        {sensorLabel}
      </span>
      <span className="ln-bar" aria-hidden>
        <i
          style={{
            width: `${Math.round((score ?? 0) * 100)}%`,
            background: monitoringActive ? riskVar(risk) : "var(--offline)",
          }}
        />
      </span>
    </button>
  );
}

/** KPI 띠: 큰 숫자 + 단위. 3D 화면 위가 아니라 본문 맨 위에 배치. */
export function KpiBand({ vessels, lines, loading = false }: { vessels: Vessel[]; lines: LineStatus[]; loading?: boolean }) {
  const counts = useMemo(() => {
    const c: Record<RiskLevel, number> = { NORMAL: 0, CAUTION: 0, DANGER: 0 };
    for (const l of lines) if (isLineMonitoringActive(l)) c[effectiveRisk(l)] += 1;
    return c;
  }, [lines]);
  const inactive = lines.filter((l) => !isLineMonitoringActive(l)).length;
  const berthed = vessels.filter((v) => v.status === "BERTHED").length;
  const approaching = vessels.filter((v) => v.status === "APPROACHING").length;
  const sub: Record<RiskLevel, string> = {
    NORMAL: inactive > 0 ? `관제 대기 ${inactive}개 별도` : "실시간 관제 중",
    CAUTION: counts.CAUTION > 0 ? "계류삭 점검 필요" : "해당 없음",
    DANGER: counts.DANGER > 0 ? "위험 반경 밖 대피 유도" : "해당 없음",
  };
  return (
    <section className="kpis" aria-label="현황 요약" aria-busy={loading} data-guide="risk-summary">
      {loading && <span className="sr-only" role="status">현황 요약 불러오는 중</span>}
      <div className="kpi">
        <span className="klabel">선박</span>
        {loading ? (
          <KpiSkel />
        ) : (
          <>
            <b className="kval">
              <CountUp value={berthed + approaching} />
              <small>척</small>
            </b>
            <span className="ksub">
              접안 {berthed} · 접근 {approaching}
            </span>
          </>
        )}
      </div>
      {(["NORMAL", "CAUTION", "DANGER"] as RiskLevel[]).map((k) => (
        <div key={k} className={`kpi ${k !== "NORMAL" && counts[k] > 0 ? `kpi--${k}` : ""}`}>
          <span className="klabel">
            <RiskStatus risk={k} label={`계류삭 ${RISK_LABEL[k]}`} />
          </span>
          {loading ? (
            <KpiSkel />
          ) : (
            <>
              <b className="kval" style={counts[k] > 0 && k !== "NORMAL" ? { color: riskVar(k) } : undefined}>
                <CountUp value={counts[k]} />
                <small>개</small>
              </b>
              <span className="ksub">{sub[k]}</span>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

/** 3D 장면 위 오버레이: 위험 경보 배너(상단), 범례(왼쪽 아래), 시계(오른쪽 아래). */
export function TwinOverlay({
  lines,
  layout,
  demo,
  marine,
  onSelectLine,
}: {
  lines: LineStatus[];
  layout: TwinLayout;
  demo: boolean;
  marine?: MarineContext | null;
  onSelectLine: (line: LineStatus) => void;
}) {
  const now = new Date();
  const danger = useMemo(
    () => lines.filter((l) => effectiveRisk(l) === "DANGER").sort((a, b) => b.riskScore - a.riskScore)[0] ?? null,
    [lines],
  );
  return (
    <div className="twin-hud">
      {marine && marine.windSpeedMs != null && (
        <section className="twin-wind" aria-label="바람과 도선 풍속 기준" title={PILOTAGE_SCOPE_NOTE}>
          {marine.windDirDeg != null && (
            <svg width="36" height="36" viewBox="-18 -18 36 36" aria-hidden>
              <circle r="16" fill="none" stroke="currentColor" strokeOpacity="0.35" />
              <text y="-8" textAnchor="middle" fontSize="8" fill="currentColor">N</text>
              {/* 바람이 불어 가는 방향(불어오는 방향 + 180°) */}
              <g transform={`rotate(${marine.windDirDeg + 180})`}>
                <path d="M0 -11 L5 4 L0 1 L-5 4 Z" fill="currentColor" />
              </g>
            </svg>
          )}
          <div>
            <b>
              {marine.windDirDeg != null && `${compass(marine.windDirDeg)}풍 `}
              {marine.windSpeedMs.toFixed(1)} m/s
            </b>
            <span>
              순간 {marine.gustMs?.toFixed(1) ?? "—"} · 도선 기준 {marine.pilotage.limitMs}{" "}
              <i className={`badge badge--${PILOTAGE_TONE[marine.pilotage.status]}`}>{PILOTAGE_LABEL[marine.pilotage.status]}</i>
              {demo && " · 예시"}
            </span>
          </div>
        </section>
      )}
      {danger && (
        <section className="twin-banner" role="alert">
          <Siren size={22} aria-hidden className="twin-banner-icon" />
          <div>
            <b>
              위험 · {danger.lineId} 파단 위험 (점수 {danger.riskScore.toFixed(2)})
            </b>
            <p>
              볼라드 {layout.bollardByLine[danger.lineId] ?? "–"} · 위험 반경 {snapbackRadius(danger)} m · 반경 밖 대피 유도
            </p>
          </div>
          <button className="btn-sm" onClick={() => onSelectLine(danger)}>
            상세
          </button>
        </section>
      )}

      <section className="twin-legend" aria-label="범례">
        {(["DANGER", "CAUTION", "NORMAL"] as RiskLevel[]).map((k) => (
          <span key={k}>
            <i className="twin-dot" style={{ background: riskVar(k) }} />
            {RISK_LABEL[k]}
          </span>
        ))}
        <span>
          <i className="twin-legend-ring" />
          위험 반경
        </span>
        <span className="twin-legend-sep" />
        <ControlHint part="left" extra="↻" label="드래그 회전" />
        <ControlHint part="wheel" extra="＋" label="휠 확대" />
        <ControlHint part="left" extra="✕" label="배경 클릭 · 선택 해제" />
        <span className="twin-legend-sep" />
        <a className="twin-credits" href={`${import.meta.env.BASE_URL}twin/credits.html`} target="_blank" rel="noreferrer">
          에셋 출처
        </a>
      </section>

      <section className="twin-clock" aria-label="현재 시각">
        <b>{fmtClock(now)}</b>
        <span>
          {fmtDate(now)} · 부산항 디지털 트윈{" "}
          <em className={demo ? "twin-live twin-live--demo" : "twin-live"}>{demo ? "시연" : "실시간"}</em>
        </span>
      </section>
    </div>
  );
}

/** 오른쪽 열 맨 위: 최근 주의·위험 경보 요약(고정) + AI 대화(AssistantChat). */
export function GuidancePanel({
  guidance,
  demo,
  onOpenEvent,
}: {
  guidance: GuidanceSnapshot | null | undefined;
  demo: boolean;
  onOpenEvent: (eventId: string) => void;
}) {
  const g = guidance?.guidance;
  return (
    <Panel title="AI 대응 가이드" at={guidance?.at} className="pn-guide">
      {!guidance && <p className="ai-note">최근 주의·위험 경보가 없습니다.</p>}
      {guidance && (
        <div className="guide-alert">
          <div className="pn-row">
            <RiskStatus risk={guidance.riskLevel} label={`${RISK_LABEL[guidance.riskLevel]} ${guidance.riskScore.toFixed(2)}`} />
            <span className="pn-sub">{guidance.lineId}</span>
          </div>
          <h3 className="pn-title">{g?.headline ?? guidance.message ?? `${guidance.lineId} 경보`}</h3>
          {g?.situation && <p className="pn-text">{g.situation}</p>}
          {!!g?.immediateActions.length && (
            <div className="pn-actions">
              <strong>즉시 조치</strong>
              <ol>
                {g.immediateActions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ol>
            </div>
          )}
          {guidance.eventId && (
            <button className="btn btn-accent btn-block" onClick={() => onOpenEvent(guidance.eventId!)}>
              상세 대응 보기
            </button>
          )}
        </div>
      )}
      <AssistantChat demo={demo} />
    </Panel>
  );
}

/** KPI 칸의 값·보조 문구 자리(첫 조회 전). 칸 높이를 실제 값과 맞춤. */
const KpiSkel = () => (
  <>
    <span className="kval">
      <Skel w={72} h={34} />
    </span>
    <Skel w="58%" />
  </>
);

/** 최근 이벤트(대시보드 요약 API의 최신 5건). */
export function RecentEventsPanel({
  events,
  at,
  demo,
  onOpen,
}: {
  events: EventRecord[];
  at?: string | null;
  demo: boolean;
  onOpen: (eventId: string) => void;
}) {
  return (
    <Panel
      title="최근 이벤트"
      at={at}
      actions={!demo && <NavLink to="/events" className="pn-link">전체 보기</NavLink>}
      empty={events.length === 0 && (demo ? "시연 모드에는 이벤트 기록이 없습니다." : "최근 이벤트가 없습니다.")}
    >
      <ul className="ev-list">
        {events.map((e) => (
          <li key={e.eventId}>
            <button className="ev-row" onClick={() => onOpen(e.eventId)}>
              <span className="ev-time num">
                {new Date(e.occurredAt).toLocaleString("ko-KR", {
                  month: "2-digit",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                })}
              </span>
              <b>{e.lineId}</b>
              <RiskStatus risk={e.riskLevel} />
              <span className="ev-flow">{WORKFLOW_LABEL[e.workflowStatus ?? "NEW"]}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
