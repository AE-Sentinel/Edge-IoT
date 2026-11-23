import { CircleCheck, CirclePause, OctagonAlert, TriangleAlert } from "lucide-react";
import type { RiskLevel } from "../lib/types";
import { RISK_LABEL } from "../twin/palette";

const ICON = { NORMAL: CircleCheck, CAUTION: TriangleAlert, DANGER: OctagonAlert } as const;

/** 위험 단계 표시: 색 + 아이콘 + 글자(색만으로 상태를 전달하지 않음). active=false는 관제 대기. */
export function RiskStatus({ risk, active = true, label }: { risk: RiskLevel; active?: boolean; label?: string }) {
  if (!active) {
    return (
      <span className="st st--OFFLINE">
        <CirclePause size={16} aria-hidden />
        {label ?? "관제 대기"}
      </span>
    );
  }
  const Icon = ICON[risk];
  return (
    <span className={`st st--${risk}`}>
      <Icon size={16} aria-hidden />
      {label ?? RISK_LABEL[risk]}
    </span>
  );
}
