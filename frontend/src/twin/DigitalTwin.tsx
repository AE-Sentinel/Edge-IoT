import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Siren } from "lucide-react";
import { api } from "../lib/api";
import type { Bollard, LineStatus, LiveData, PortLogEntry } from "../lib/types";
import { VesselDetail } from "../components/VesselDetail";
import { BollardDetail } from "../components/BollardDetail";
import { BollardForm } from "../components/BollardForm";
import { EventDetail } from "../features/EventDetail";
import { LineDetail } from "../features/LineDetail";
import { LineForm } from "../components/LineForm";
import { PortScene, type FocusHandle } from "./PortScene";
import { GuidancePanel, KpiBand, RecentEventsPanel, TwinOverlay } from "./Hud";
import { MarinePanel } from "../components/MarinePanel";
import { PortCallsPanel } from "../components/PortCallsPanel";
import { berthCheck, terminalFor, useMarine, usePortCalls } from "../lib/northPort";
import { ControlOverlay } from "./overlays/ControlOverlay";
import { ReplayBar, replayLines, replayState } from "./overlays/ReplayBar";
import { approachState, computeTwinLayout, BOLLARD_Z, QUAY_TOP } from "./layout";

/** 관제 대시보드(_maestro 구성): KPI 띠 + [3D 트윈 카드 | 오른쪽 열(AI 대응 가이드·계류삭·최근 이벤트)].
 *  선택 선박은 주소 `?vessel=`로 공유해 사이드바·선석 토글·3D 장면이 같은 값을 사용. */
export function DigitalTwin({ live, demo = false }: { live: LiveData; demo?: boolean }) {
  const { lines, vessels, bollards, loaded, error, reload, liveReadings, summary, guidance } = live;
  const [params, setParams] = useSearchParams();
  const portCalls = usePortCalls(demo);
  const marine = useMarine(demo);

  // 관제일지 재생: ?replay=<from>~<to>. 시연 모드는 기록이 없으므로 재생하지 않음.
  const replayParam = demo ? null : params.get("replay");
  const [replayLog, setReplayLog] = useState<PortLogEntry[] | null>(null);
  const [replayIdx, setReplayIdx] = useState(0);
  useEffect(() => {
    setReplayLog(null);
    if (!replayParam) return;
    const [from, to] = replayParam.split("~");
    let alive = true;
    api
      .portLog(from, to)
      .then((r) => {
        if (!alive) return;
        const asc = [...r.entries].reverse();
        setReplayLog(asc);
        setReplayIdx(Math.max(0, asc.length - 1));
      })
      .catch(() => alive && setReplayLog([]));
    return () => {
      alive = false;
    };
  }, [replayParam]);
  const replay = useMemo(
    () => (replayLog?.length ? replayState(replayLog, replayLog[replayIdx].at, portCalls.data?.inPort ?? []) : null),
    [replayLog, replayIdx, portCalls.data],
  );
  const sceneLines = useMemo(() => (replay ? replayLines(lines, replay.risk) : lines), [replay, lines]);
  const portVessels = replay ? replay.vessels : portCalls.data?.inPort ?? [];
  const exitReplay = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("replay");
        return next;
      },
      { replace: true },
    );
  const selectedVesselId = params.get("vessel");
  const setSelectedVesselId = useCallback(
    (id: string | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set("vessel", id);
          else next.delete("vessel");
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const [detailVesselId, setDetailVesselId] = useState<string | null>(null);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [selectedBollardId, setSelectedBollardId] = useState<string | null>(null);
  const [editingBollard, setEditingBollard] = useState<Bollard | null>(null);
  const [creatingBollard, setCreatingBollard] = useState(false);
  const [lineModal, setLineModal] = useState<{ presetBollardId?: string; lockBollard?: boolean } | null>(null);
  const [eventId, setEventId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [focus, setFocus] = useState<FocusHandle | null>(null);
  const focusSeq = useRef(0);

  // 시연·테스트용 시각 고정: ?tod=13.5 처럼 시각(0–24h)을 지정하면 낮/밤
  // 상태를 그 시각으로 고정한다. 미지정 시 실제 현재 시각을 따라간다.
  const hourOverride = useMemo(() => {
    const v = new URLSearchParams(window.location.search).get("tod");
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) ? ((n % 24) + 24) % 24 : undefined;
  }, []);

  // 1 Hz HUD clock — drives 시계, ETA labels and approach sub-lines.
  const epoch = useMemo(() => Date.now(), []);
  const [nowSec, setNowSec] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNowSec((Date.now() - epoch) / 1000), 1000);
    return () => clearInterval(t);
  }, [epoch]);

  // Geometry only re-computes when the fleet or line↔vessel mapping changes,
  // not on every risk-score tick.
  const layoutKey = useMemo(
    () =>
      vessels
        .map((v) => `${v.vesselId}:${v.status}:${v.lengthOverallM ?? ""}:${v.berthId}`)
        .sort()
        .join("|") +
      "#" +
      lines
        .map((l) => `${l.lineId}:${l.vesselId ?? ""}:${l.bollardId ?? ""}`)
        .sort()
        .join("|") +
      "#" +
      bollards
        .map((b) => `${b.bollardId}:${b.berthId}:${b.positionM}`)
        .sort()
        .join("|") +
      "#" +
      portVessels.map((v) => `${v.callSign}:${v.loaEstimateM}:${v.longStay}`).join("|"),
    [vessels, lines, bollards, portVessels],
  );
  const layout = useMemo(
    () => computeTwinLayout(vessels, lines, bollards, portVessels),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layoutKey],
  );

  const focusCamera = useCallback(
    (vesselId: string) => {
      const ship = layout.ships.find((s) => s.vessel.vesselId === vesselId);
      if (ship) {
        // 홋줄 관제 시점: 안벽(볼라드) 쪽에서 배를 바라봐 계류삭이 선체에 가리지
        // 않고 정면으로 보이게 한다. 시선 타겟은 볼라드–선체 사이 계류삭 구간,
        // 카메라는 그 반대편(안벽/야드 쪽, -z) 위쪽에 둔다.
        const fairleadZ = ship.z - ship.beam / 2 + 0.4;
        const midZ = (BOLLARD_Z + fairleadZ) / 2;
        const camX = ship.x - ship.length * 0.06;
        const camY = QUAY_TOP + ship.deckY + 48;
        const camZ = BOLLARD_Z - (95 + ship.beam * 1.1);
        setFocus({
          key: ++focusSeq.current,
          get: () => [ship.x, QUAY_TOP + ship.deckY * 0.55, midZ] as const,
          cam: () => [camX, camY, camZ] as const,
        });
        return;
      }
      const plan = layout.approaches.find((p) => p.vessel.vesselId === vesselId);
      if (plan) {
        const t0 = epoch;
        setFocus({
          key: ++focusSeq.current,
          get: () => {
            const st = approachState(plan, (Date.now() - t0) / 1000);
            return [st.x, plan.deckY, st.z] as const;
          },
        });
      }
    },
    [layout, epoch],
  );
  // 선택 선박이 바뀌면(사이드바·선석 토글·3D 클릭) 카메라 이동. 배치 재계산만으로는 다시 이동하지 않음
  const focusRef = useRef(focusCamera);
  focusRef.current = focusCamera;
  useEffect(() => {
    if (selectedVesselId) focusRef.current(selectedVesselId);
  }, [selectedVesselId, loaded]);
  // 3D·패널에서 같은 선박을 다시 누르면 주소가 그대로라 직접 카메라 이동
  const focusVessel = (vesselId: string) => {
    setSelectedVesselId(vesselId);
    focusRef.current(vesselId);
  };

  // Any line click opens its live status window (works in demo + live).
  const openLine = useCallback((line: LineStatus) => setSelectedLineId(line.lineId), []);

  // 사이드바(대시보드 밖)의 계류삭·선박 상세 요청은 주소 ?line= / ?detail=1 로 전달된 뒤 한 번 소비함
  const lineParam = params.get("line");
  const detailParam = params.get("detail");
  useEffect(() => {
    if (!lineParam && !detailParam) return;
    if (lineParam) setSelectedLineId(lineParam);
    if (detailParam && selectedVesselId) setDetailVesselId(selectedVesselId);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("line");
        next.delete("detail");
        return next;
      },
      { replace: true },
    );
  }, [lineParam, detailParam, selectedVesselId, setParams]);

  const runTestAlert = useCallback(async () => {
    setTesting(true);
    try {
      const danger = lines
        .filter((l) => l.riskLevel === "DANGER")
        .sort((a, b) => b.riskScore - a.riskScore)[0];
      await api.testAlert(danger?.lineId ?? lines[0]?.lineId);
    } catch {
      /* surfaced via alerts pipeline; ignore here */
    } finally {
      setTesting(false);
    }
  }, [lines]);

  // Esc = 선택 해제
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedVesselId(null);
        setSelectedLineId(null);
        setSelectedBollardId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSelectedVesselId]);

  const approachSub = (vesselId: string): string | null => {
    const plan = layout.approaches.find((p) => p.vessel.vesselId === vesselId);
    if (!plan) return null;
    const st = approachState(plan, nowSec);
    return st.arrived
      ? "접안 대기 중"
      : `잔여 ${(st.distM / 1000).toFixed(1)} km · 도착 예정 ${Math.max(1, Math.ceil(st.etaSec / 60))}분`;
  };

  const detailVessel = vessels.find((v) => v.vesselId === detailVesselId) ?? null;
  const selectedLine = selectedLineId ? lines.find((l) => l.lineId === selectedLineId) ?? null : null;
  const selectedBollard = selectedBollardId
    ? bollards.find((b) => b.bollardId === selectedBollardId) ?? null
    : null;

  const selectedVessel = vessels.find((v) => v.vesselId === selectedVesselId) ?? null;

  return (
    <div className="dash">
      <KpiBand vessels={vessels} lines={lines} />
      <div className="dash-grid">
        <section className="card twin-card" aria-label="부산항 디지털 트윈">
          <div className="twin-head">
            <div>
              <h2>부산항 디지털 트윈</h2>
              <p>
                {selectedVessel
                  ? [`${selectedVessel.berthId || "–"} 선석 · ${selectedVessel.name}`, approachSub(selectedVessel.vesselId)]
                      .filter(Boolean)
                      .join(" · ")
                  : "선박을 고르면 해당 계류삭으로 화면이 이동합니다."}
              </p>
            </div>
            {!demo && (
              <div className="tw-tools">
                <button className="btn-sm" onClick={runTestAlert} disabled={testing}>
                  <Siren size={16} aria-hidden />
                  {testing ? "발송 중" : "테스트 경보"}
                </button>
                <button className="btn-sm" onClick={() => setCreatingBollard(true)} data-guide="bollard-setup">
                  <Plus size={16} aria-hidden />
                  볼라드 추가
                </button>
              </div>
            )}
          </div>
          <div className="twin-stage">
            {!loaded ? (
              <div className="center twin-wait">
                <div className="spin" />
              </div>
            ) : (
              <>
                <PortScene
                  layout={layout}
                  lines={sceneLines}
                  selectedVesselId={selectedVesselId}
                  selectedBollardId={selectedBollardId}
                  nowSec={nowSec}
                  focus={focus}
                  hourOverride={hourOverride}
                  onSelectVessel={focusVessel}
                  onSelectLine={openLine}
                  onSelectBollard={(id) => {
                    setSelectedBollardId(id);
                    setSelectedLineId(null);
                  }}
                  onClearSelection={() => setSelectedVesselId(null)}
                >
                  <ControlOverlay layout={layout} marine={marine.data} portCalls={portCalls.data} />
                </PortScene>
                <TwinOverlay lines={sceneLines} layout={layout} demo={demo} marine={marine.data} onSelectLine={openLine} />
                {replayParam && (
                  <ReplayBar entries={replayLog ?? []} index={replayIdx} onIndex={setReplayIdx} onExit={exitReplay} />
                )}
              </>
            )}
            {error && <div className="twin-error">데이터 로드 오류: {error}</div>}
          </div>
        </section>

        <aside className="dash-rail" aria-label="관제 패널">
          <GuidancePanel guidance={guidance} demo={demo} onOpenEvent={setEventId} />
          <MarinePanel data={marine.data} error={marine.error} demo={demo} />
          <PortCallsPanel data={portCalls.data} error={portCalls.error} demo={demo} />
          <RecentEventsPanel
            events={summary?.recentEvents ?? []}
            at={summary?.generatedAt}
            demo={demo}
            onOpen={setEventId}
          />
        </aside>
      </div>

      {detailVessel && (
        <VesselDetail
          vessel={detailVessel}
          lines={lines}
          berth={berthCheck(
            detailVessel.lengthOverallM,
            layout.ships.find((s) => s.vessel.vesselId === detailVessel.vesselId)?.beam ??
              (detailVessel.lengthOverallM ? detailVessel.lengthOverallM * 0.16 : null),
            terminalFor(detailVessel.berthId, portCalls.data?.terminals ?? [])?.berthM,
          )}
          onClose={() => setDetailVesselId(null)}
          onOpenLine={(l) => {
            setDetailVesselId(null);
            openLine(l);
          }}
        />
      )}

      {selectedLine && (
        <LineDetail
          line={selectedLine}
          liveReading={liveReadings[selectedLine.lineId] ?? null}
          vesselName={vessels.find((v) => v.vesselId === selectedLine.vesselId)?.name ?? null}
          bollardLabel={layout.bollardByLine[selectedLine.lineId] ?? selectedLine.bollardId}
          onClose={() => setSelectedLineId(null)}
          onOpenEvent={(id) => {
            setSelectedLineId(null);
            setEventId(id);
          }}
          readOnly={demo}
          onChanged={reload}
        />
      )}

      {selectedBollard && (
        <BollardDetail
          bollard={selectedBollard}
          lines={lines}
          vessels={vessels}
          readOnly={demo}
          onClose={() => setSelectedBollardId(null)}
          onEdit={(b) => setEditingBollard(b)}
          onChanged={reload}
          onOpenLine={(l) => {
            setSelectedBollardId(null);
            openLine(l);
          }}
          onCreateLine={(b) => setLineModal({ presetBollardId: b.bollardId, lockBollard: true })}
        />
      )}
      {editingBollard && (
        <BollardForm
          existing={editingBollard}
          onClose={() => setEditingBollard(null)}
          onSaved={() => {
            setEditingBollard(null);
            reload();
          }}
        />
      )}
      {creatingBollard && (
        <BollardForm
          onClose={() => setCreatingBollard(false)}
          onSaved={() => {
            setCreatingBollard(false);
            reload();
          }}
        />
      )}
      {lineModal && (
        <LineForm
          presetBollardId={lineModal.presetBollardId}
          lockBollard={lineModal.lockBollard}
          onClose={() => setLineModal(null)}
          onSaved={() => {
            setLineModal(null);
            reload();
          }}
        />
      )}

      {eventId && <EventDetail eventId={eventId} onClose={() => setEventId(null)} />}
    </div>
  );
}
