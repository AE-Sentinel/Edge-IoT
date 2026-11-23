import { useEffect, useState } from "react";
import type { BollardCandidate, MoorResult, RegisterForm } from "../../lib/realVesselMooring";
import type { PortCallVessel } from "../../lib/types";


/** 실데이터(Port-MIS) 선박 접안 등록 카드: 입력(볼라드 선택) → 결과. 선박 정보는 PortCallModal이 먼저 보여 줌.
 *  모달이 아니라 트윈 위에 떠 있어, 등록 중에도 3D 장면의 볼라드를 눌러 고를 수 있음. */
export function RealVesselCard({
  port,
  sample,
  demo,
  candidates,
  picked,
  berthOptions,
  onTogglePick,
  onStartPicking,
  onClose,
  onSubmit,
  onDone,
}: {
  port: PortCallVessel;
  sample: boolean;
  demo: boolean;
  candidates: BollardCandidate[];
  picked: string[];
  berthOptions: string[];
  onTogglePick: (bollardId: string) => void;
  onStartPicking: (on: boolean) => void;
  onClose: () => void;
  onSubmit: (form: RegisterForm) => Promise<MoorResult>;
  onDone: (vesselId: string) => void;
}) {
  const [step, setStep] = useState<"form" | "result">("form");
  const [name, setName] = useState(port.name);
  const [vesselType, setVesselType] = useState(port.type);
  const [loa, setLoa] = useState(port.loaEstimateM != null ? String(port.loaEstimateM) : "");
  const [berthId, setBerthId] = useState(port.berth);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MoorResult | null>(null);

  useEffect(() => onStartPicking(true), []); // eslint-disable-line react-hooks/exhaustive-deps -- once per opened card

  const submit = async () => {
    const errs: string[] = [];
    const loaNum = loa.trim() ? Number(loa) : null;
    if (!name.trim()) errs.push("선박명을 입력하십시오.");
    if (!berthId.trim()) errs.push("선석을 입력하십시오.");
    if (loaNum != null && (!Number.isFinite(loaNum) || loaNum < 20 || loaNum > 450)) errs.push("전장(LOA)은 20~450 m 범위로 입력하십시오.");
    if (picked.length === 0) errs.push("계류삭을 연결할 볼라드를 1개 이상 고르십시오.");
    setErrors(errs);
    if (errs.length) return;
    setBusy(true);
    try {
      const r = await onSubmit({ name, vesselType, lengthOverallM: loaNum, berthId });
      if (!r.vessel) {
        setErrors([r.error ?? "선박 등록에 실패했습니다."]);
        return;
      }
      setResult(r);
      setStep("result");
      onStartPicking(false);
    } finally {
      setBusy(false);
    }
  };

  const failed = result?.steps.filter((s) => !s.ok) ?? [];
  return (
    <section className="twin-reg" aria-label="실데이터 선박 접안 등록">
      <div className="twin-reg-head">
        <div>
          <b>{port.name}</b>
          <span>
            {sample ? "예시" : "실데이터"} · Port-MIS · 센서 없음{demo && " · 시연(저장 안 됨)"}
          </span>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="닫기">
          ×
        </button>
      </div>

      {step === "form" && (
        <>
          <div className="field">
            <label htmlFor="rv-name">선박명</label>
            <input id="rv-name" className="input-light" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="twin-reg-row">
            <div className="field">
              <label htmlFor="rv-type">선종</label>
              <input id="rv-type" className="input-light" value={vesselType} onChange={(e) => setVesselType(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rv-loa">전장 LOA (m)</label>
              <input id="rv-loa" className="input-light" inputMode="decimal" value={loa} onChange={(e) => setLoa(e.target.value)} />
              <small>총톤수 기반 추정값입니다. 알면 고치십시오.</small>
            </div>
          </div>
          <div className="field">
            <label htmlFor="rv-berth">선석</label>
            <input id="rv-berth" className="input-light" list="rv-berths" value={berthId} onChange={(e) => setBerthId(e.target.value)} />
            <datalist id="rv-berths">
              {berthOptions.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
            <small>Port-MIS 계선시설명이 기본값입니다. 관제 선석 이름과 다르면 고르거나 고치십시오.</small>
          </div>
          <fieldset className="twin-reg-pick">
            <legend>볼라드 선택 ({picked.length}개) · 3D 장면에서 파란 링을 눌러도 됩니다</legend>
            {candidates.length === 0 && <p className="twin-reg-note">연결할 수 있는 볼라드가 없습니다. 볼라드를 먼저 추가하십시오.</p>}
            {candidates.slice(0, 8).map((c) => (
              <label key={c.bollardId} className={picked.includes(c.bollardId) ? "on" : undefined}>
                <input type="checkbox" checked={picked.includes(c.bollardId)} onChange={() => onTogglePick(c.bollardId)} />
                <b>{c.label}</b>
                <span>
                  연결 {c.used}/2 · {c.freeLineId ? `빈 계류삭 ${c.freeLineId} 연결` : "새 계류삭"} · 약 {c.distanceM} m{c.near && " · 근처"}
                </span>
              </label>
            ))}
          </fieldset>
          <p className="twin-reg-note">새 계류삭은 센서 미연결(설치 후 연결)로 등록됩니다. 센서는 계류삭 상세에서 연결하십시오.</p>
          {errors.length > 0 && (
            <div className="err" role="alert">
              {errors.map((e) => (
                <div key={e}>{e}</div>
              ))}
            </div>
          )}
          <div className="twin-reg-actions">
            <button className="btn btn-ghost" onClick={onClose} disabled={busy}>
              취소
            </button>
            <button className="btn btn-accent" onClick={submit} disabled={busy}>
              {busy ? "등록 중" : "등록·연결"}
            </button>
          </div>
        </>
      )}

      {step === "result" && result?.vessel && (
        <>
          <p className="twin-reg-note">
            {result.vessel.name}을(를) 관리 선박으로 등록했습니다. 계류삭 {result.steps.filter((s) => s.ok).length}개 연결
            {failed.length > 0 && `, ${failed.length}개 실패`}.
          </p>
          <ul className="twin-reg-steps">
            {result.steps.map((s) => (
              <li key={s.bollardId} className={s.ok ? undefined : "bad"}>
                {s.label} · {s.how === "attached" ? "기존 계류삭 연결" : "새 계류삭"} · {s.ok ? "완료" : `실패: ${s.error}`}
              </li>
            ))}
          </ul>
          {failed.length > 0 && <p className="twin-reg-note">실패한 볼라드는 볼라드 상세에서 계류삭을 추가해 다시 연결하십시오.</p>}
          <button className="btn btn-accent btn-block" onClick={() => onDone(result.vessel!.vesselId)}>
            선박 보기
          </button>
        </>
      )}
    </section>
  );
}
