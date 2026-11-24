import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation, useSearchParams } from "react-router-dom";
import {
  Cable,
  ChartColumn,
  ChevronDown,
  CircleHelp,
  FileText,
  LayoutDashboard,
  ListChecks,
  LogOut,
  NotebookPen,
  Ship,
  Menu,
  Moon,
  Sun,
  X,
} from "lucide-react";
import { Skeleton } from "./Skeleton";
import type { Bollard, LineStatus, LiveSensorReading, RealtimeConnectionState, Vessel } from "../lib/types";
import { useTheme } from "../lib/theme";
import { effectiveRisk, isLineMonitoringActive, STATUS_LABEL, worstRisk } from "../twin/palette";
import { RiskStatus } from "./RiskStatus";
import { LineRow, sortLines } from "../twin/Hud";

/* 화면 틀(_maestro 구성): 상단바(로고, 선석 토글, 탭, 오른쪽 도구) + 왼쪽 사이드바(전체 현황, 선박 목록, 관리 메뉴) + 본문
   - 743px 이하: 사이드바는 메뉴 버튼으로 여는 서랍 */
export function Shell({
  home = "/",
  toggle,
  tabs,
  tools,
  side,
  children,
}: {
  home?: string;
  toggle?: ReactNode;
  tabs?: ReactNode;
  tools?: ReactNode;
  side: ReactNode;
  children: ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();
  // 주소 변경 시 열린 서랍 닫기
  useEffect(() => setDrawer(false), [location.pathname, location.search]);
  return (
    <div className="app">
      <header className="top">
        <button
          className="icon menu-btn"
          onClick={() => setDrawer(!drawer)}
          aria-expanded={drawer}
          aria-controls="side"
          aria-label={drawer ? "메뉴 닫기" : "메뉴 열기"}
        >
          {drawer ? <X size={20} /> : <Menu size={20} />}
        </button>
        <NavLink className="brand" to={home} aria-label="AE-Sentinel 전체 현황">
          <img className="brand-logo" src={`${import.meta.env.BASE_URL}aes-logo.svg`} alt="" />
        </NavLink>
        <span className="slash" aria-hidden>
          /
        </span>
        {toggle}
        {tabs}
        <div className="tools">{tools}</div>
      </header>
      <div className="body">
        <aside id="side" className={drawer ? "side open" : "side"} aria-label="이동">
          {side}
        </aside>
        {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-hidden />}
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

/** 상단 탭: 대시보드·통계·리포트·이벤트. 관리 화면은 사이드바 아래 메뉴. */
export function MainTabs() {
  const tab = (to: string, icon: ReactNode, label: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? "on" : undefined)}>
      {icon}
      {label}
    </NavLink>
  );
  return (
    <nav className="vtabs" aria-label="주요 화면" data-guide="navigation">
      {tab("/", <LayoutDashboard size={18} aria-hidden />, "대시보드", true)}
      {tab("/stats", <ChartColumn size={18} aria-hidden />, "통계")}
      {tab("/report", <FileText size={18} aria-hidden />, "리포트")}
      {tab("/calls", <Ship size={18} aria-hidden />, "입출항")}
      {tab("/log", <NotebookPen size={18} aria-hidden />, "관제일지")}
      {tab("/events", <ListChecks size={18} aria-hidden />, "이벤트")}
    </nav>
  );
}

const vesselRisk = (lines: LineStatus[]) => {
  const monitored = lines.filter(isLineMonitoringActive);
  return { active: monitored.length > 0, risk: worstRisk(monitored.map((l) => effectiveRisk(l))) };
};

function useLinesByVessel(lines: LineStatus[]) {
  return useMemo(() => {
    const m = new Map<string, LineStatus[]>();
    for (const l of lines) {
      if (!l.vesselId) continue;
      m.set(l.vesselId, [...(m.get(l.vesselId) ?? []), l]);
    }
    return m;
  }, [lines]);
}

const activeVessels = (vessels: Vessel[]) =>
  vessels
    .filter((v) => v.status !== "DEPARTED")
    .sort(
      (a, b) =>
        // 센서 관제 선박 먼저, Port-MIS 자동 계류 선박은 뒤(사이드바·상단 선택 공통)
        Number(a.source === "PORT_MIS") - Number(b.source === "PORT_MIS") ||
        (a.status === "BERTHED" ? 0 : 1) - (b.status === "BERTHED" ? 0 : 1) ||
        a.berthId.localeCompare(b.berthId) ||
        a.name.localeCompare(b.name),
    );

/** 선석 토글: 로고 오른쪽. 누르면 선석 목록(선박, 상태, 계류삭 수) 표시, 선택하면 해당 선박으로 이동. */
export function BerthToggle({
  vessels,
  lines,
  onSelect,
}: {
  vessels: Vessel[];
  lines: LineStatus[];
  onSelect: (vesselId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [params] = useSearchParams();
  const byVessel = useLinesByVessel(lines);
  const list = activeVessels(vessels);
  const current = list.find((v) => v.vesselId === params.get("vessel"));
  const all = vesselRisk(lines);
  const cur = current ? vesselRisk(byVessel.get(current.vesselId) ?? []) : all;

  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        box.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("mousedown", out);
    document.addEventListener("keydown", esc);
    box.current?.querySelector<HTMLElement>(".bt-menu button")?.focus();
    return () => {
      document.removeEventListener("mousedown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // 열릴 때 한 번만 현재 선박을 보이는 위치로(실시간 갱신 중 스크롤을 되돌리지 않게)
  useEffect(() => {
    if (open) menu.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open]);

  return (
    <div className="bt" ref={box}>
      <button className="bt-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true">
        <span className="bt-cur">{current ? `${current.berthId || "–"} · ${current.name}` : "부산항 전체"}</span>
        <RiskStatus risk={cur.risk} active={cur.active} />
        <ChevronDown size={18} aria-hidden />
      </button>
      {open && (
        <div
          className="bt-menu"
          role="menu"
          aria-label="선석 선택"
          ref={menu}
        >
          {list.length === 0 && <p className="bt-empty">접안·접근 중인 선박이 없습니다.</p>}
          {list.map((v) => {
            const vl = byVessel.get(v.vesselId) ?? [];
            const st = vesselRisk(vl);
            return (
              <button
                key={v.vesselId}
                role="menuitem"
                aria-current={v.vesselId === current?.vesselId ? "true" : undefined}
                onClick={() => {
                  setOpen(false);
                  onSelect(v.vesselId);
                }}
              >
                <span className="bt-name">
                  <b>{v.name}</b>
                  <small>
                    {v.berthId || "선석 미지정"} · {STATUS_LABEL[v.status]}
                  </small>
                </span>
                <RiskStatus risk={st.risk} active={st.active} />
                <span className="bt-n">계류삭 {vl.length}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 사이드바: 전체 현황 + 선박 목록(접안 → 접근 → 출항) + 관리 메뉴. */
export function SideNav({
  home,
  vessels,
  lines,
  bollards = [],
  liveReadings = {},
  onSelect,
  onSelectLine,
  onOpenVessel,
  foot,
  loading = false,
}: {
  home: string;
  vessels: Vessel[];
  lines: LineStatus[];
  bollards?: Bollard[];
  liveReadings?: Record<string, LiveSensorReading>;
  onSelect: (vesselId: string) => void;
  onSelectLine?: (vesselId: string, lineId: string) => void;
  onOpenVessel?: (vesselId: string) => void;
  foot?: ReactNode;
  /** 첫 조회 전: 선박 카드 스켈레톤 표시(빈 목록 안내 대신). */
  loading?: boolean;
}) {
  const location = useLocation();
  const [params] = useSearchParams();
  const selected = location.pathname === home ? params.get("vessel") : null;
  const byVessel = useLinesByVessel(lines);
  const list = activeVessels(vessels);
  const departed = vessels.filter((v) => v.status === "DEPARTED");
  const loose = lines.filter((l) => !l.vesselId).length;
  const overview = location.pathname === home && !selected;
  const bollardLabel = useMemo(() => new Map(bollards.map((b) => [b.bollardId, b.label || b.bollardId])), [bollards]);
  // 트윈에서 고른 선박이 스크롤 목록 밖에 있으면 보이는 위치로 이동
  useEffect(() => {
    if (selected) document.querySelector(".vessels .vs-item.on")?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  // 센서로 관제하는 선박을 먼저, Port-MIS 자동 계류 선박(센서 없음)은 아래 묶음으로
  const fleet = list.filter((v) => v.source !== "PORT_MIS");
  const auto = list.filter((v) => v.source === "PORT_MIS");
  const item = (v: Vessel) => {
    const vl = byVessel.get(v.vesselId) ?? [];
    const st = vesselRisk(vl);
    const on = v.vesselId === selected;
    return (
      <li key={v.vesselId} className={on ? "vs-item on" : "vs-item"}>
        <button className={on ? "vs on" : "vs"} aria-pressed={on} onClick={() => onSelect(v.vesselId)}>
          <span className="vs-name">{v.name}</span>
          <span className="vs-berth">
            {v.berthId || "–"} · {STATUS_LABEL[v.status]}
          </span>
          <RiskStatus risk={st.risk} active={st.active} />
          <span className="vs-n">계류삭 {vl.length}</span>
          {v.portMisDepartedAt && <span className="vs-flag">Port-MIS 출항 신고 · 출항 처리 필요</span>}
        </button>
        {on && (
          <div className="vs-lines" role="group" aria-label={`${v.name} 계류삭`}>
            <p className="vs-lines-head">
              <Cable size={16} aria-hidden />이 선박의 계류삭 {vl.length}개
            </p>
            {vl.length === 0 && <p className="side-empty">연결된 계류삭이 없습니다.</p>}
            {vl
              .slice()
              .sort(sortLines)
              .map((l) => (
                <LineRow
                  key={l.lineId}
                  line={l}
                  reading={liveReadings[l.lineId]}
                  bollardId={l.bollardId ? bollardLabel.get(l.bollardId) ?? l.bollardId : undefined}
                  onClick={() => onSelectLine?.(v.vesselId, l.lineId)}
                />
              ))}
            {onOpenVessel && (
              <button className="vs-detail" onClick={() => onOpenVessel(v.vesselId)}>
                선박 상세 보기
              </button>
            )}
          </div>
        )}
      </li>
    );
  };
  return (
    <>
      <NavLink className={overview ? "side-link on" : "side-link"} to={home} end aria-current={overview ? "page" : undefined}>
        <LayoutDashboard size={20} aria-hidden />
        전체 현황
      </NavLink>
      <nav className="vessels" aria-label="선박 선택" data-guide="control-list">
        <h2>{loading ? "선박" : `선박 ${fleet.length}척`}</h2>
        {loading && <Skeleton variant="cards" label="선박 목록 불러오는 중" />}
        {!loading && list.length === 0 && <p className="side-empty">등록된 선박이 없습니다. 선박 관리에서 등록하십시오.</p>}
        <ol>{fleet.map(item)}</ol>
        {auto.length > 0 && (
          <>
            <h2 className="vessels-sub">Port-MIS 재항 {auto.length}척 · 센서 없음</h2>
            <ol>{auto.map(item)}</ol>
          </>
        )}
        {(loose > 0 || departed.length > 0) && (
          <p className="side-note">
            {loose > 0 && `미계선 계류삭 ${loose}개`}
            {loose > 0 && departed.length > 0 && " · "}
            {departed.length > 0 && `출항 ${departed.length}척`}
          </p>
        )}
      </nav>
      {foot && <div className="side-foot">{foot}</div>}
    </>
  );
}

const REALTIME_LABEL: Record<RealtimeConnectionState, string> = {
  disabled: "실시간 미설정",
  connecting: "실시간 연결 중",
  connected: "실시간 연결됨",
  reconnecting: "실시간 재연결 중",
  offline: "네트워크 오프라인",
};

export function RealtimeStatus({ state, lastAt }: { state: RealtimeConnectionState; lastAt: string | null }) {
  const title = lastAt
    ? `${REALTIME_LABEL[state]} · 최근 이벤트 ${new Date(lastAt).toLocaleString("ko-KR")}`
    : REALTIME_LABEL[state];
  return (
    <span className={state === "connected" ? "live" : "live stale"} title={title} data-guide="connection-status">
      <i aria-hidden />
      <span>{REALTIME_LABEL[state]}</span>
    </span>
  );
}

export function ThemeButton() {
  const [theme, toggle] = useTheme();
  return (
    <button className="icon" onClick={toggle} aria-label={theme === "dark" ? "밝은 화면으로 전환" : "어두운 화면으로 전환"}>
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

export function GuideButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="tool-btn" onClick={onClick} data-guide="guide-launch">
      <CircleHelp size={18} aria-hidden />
      <span>사용 가이드</span>
    </button>
  );
}

export function UserButton({ email, onSignOut }: { email: string | null; onSignOut: () => void }) {
  return (
    <button className="tool-btn" onClick={onSignOut} title={email ? `${email} 로그아웃` : "로그아웃"}>
      <LogOut size={18} aria-hidden />
      <span>로그아웃</span>
    </button>
  );
}

