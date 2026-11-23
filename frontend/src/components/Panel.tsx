import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Skeleton } from "./Skeleton";

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

/** 패널 공통 틀: 제목, 데이터 기준 시각, 보조 동작, 로딩(스켈레톤)·빈 상태·오류. */
export function Panel({
  title,
  at,
  actions,
  error,
  loading,
  empty,
  className = "",
  guide,
  skeleton,
  children,
}: {
  title: ReactNode;
  at?: string | null;
  actions?: ReactNode;
  error?: string | null;
  loading?: boolean;
  empty?: string | false;
  className?: string;
  guide?: string;
  /** 로딩 중 표시할 스켈레톤. 실제 콘텐츠 배치에 맞춤. 없으면 목록 행 3개. */
  skeleton?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={`card pn ${className}`} aria-busy={loading} data-guide={guide}>
      <div className="pn-head">
        <h2>{title}</h2>
        <span className="pn-meta">
          {at && <time dateTime={at}>기준 {hhmm(at)}</time>}
          {actions}
        </span>
      </div>
      {error && (
        <p className="pn-error" role="alert">
          <TriangleAlert size={16} aria-hidden />
          {error}
        </p>
      )}
      {loading ? (
        skeleton ?? <Skeleton />
      ) : empty ? (
        <p className="pn-empty">{empty}</p>
      ) : (
        <div className="pn-body">{children}</div>
      )}
    </section>
  );
}
