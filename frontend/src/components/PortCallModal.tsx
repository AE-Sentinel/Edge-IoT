import { BERTH_LABEL, BERTH_TONE } from "../lib/northPort";
import type { PortCallVessel } from "../lib/types";
import { Modal } from "./Modal";

export const when = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    : "—";

/** 실데이터(Port-MIS) 선박 상세: 트윈의 실데이터 선박, 입출항 탭 표, 대시보드 요약 카드에서 공통으로 엶. */
export function PortCallModal({
  port,
  sample,
  onClose,
  onRegister,
}: {
  port: PortCallVessel;
  sample: boolean;
  onClose: () => void;
  /** 관리 선박으로 접안 등록. 없으면 버튼을 표시하지 않음. */
  onRegister?: () => void;
}) {
  return (
    <Modal
      title={port.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            닫기
          </button>
          {onRegister && (
            <button className="btn btn-accent" onClick={onRegister}>
              접안 등록 · 계류삭 연결
            </button>
          )}
        </>
      }
    >
      <p className="pc-source">{sample ? "예시 데이터(시연 모드)" : "실데이터 · 해양수산부 Port-MIS 입출항 신고"} · 센서 없음</p>
      <dl className="twin-reg-kv">
        <dt>선종 · 국적</dt>
        <dd>
          {port.type} · {port.nationality}
        </dd>
        <dt>총톤수</dt>
        <dd>{port.grossTonnage != null ? `${port.grossTonnage.toLocaleString("ko-KR")}톤` : "—"}</dd>
        <dt>계선시설</dt>
        <dd>{port.berth}</dd>
        <dt>입항</dt>
        <dd>
          {when(port.arrivedAt)}
          {port.hoursInPort != null && ` · ${Math.round(port.hoursInPort)}시간 경과`}
          {port.longStay && <i className="badge badge--CAUTION">장기 계류 · 계류삭 점검 권고</i>}
        </dd>
        <dt>출항 예정</dt>
        <dd>{when(port.departureEta)}</dd>
        <dt>선석 길이</dt>
        <dd>
          <i className={`badge badge--${BERTH_TONE[port.berthCheck.status]}`}>{BERTH_LABEL[port.berthCheck.status]}</i>
          {port.loaEstimateM != null && ` LOA 약 ${port.loaEstimateM} m(총톤수 추정)`}
        </dd>
      </dl>
      {onRegister && (
        <p className="twin-reg-note">센서가 연결되지 않은 선박입니다. 관리 선박으로 등록하고 볼라드에 계류삭을 연결하면 위험 감시 대상이 됩니다.</p>
      )}
    </Modal>
  );
}
