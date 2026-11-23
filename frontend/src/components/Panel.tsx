import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

/** 패널 공통 틀: 제목, 데이터 기준 시각, 보조 동작, 로딩·빈 상태·오류. */
export function Panel({
  title,
  at,
  actions,
  error,
  loading,
  empty,
  className = "",
  guide,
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
        <div className="pn-skel" aria-hidden>
          <i />
          <i />
          <i />
        </div>
      ) : empty ? (
        <p className="pn-empty">{empty}</p>
      ) : (
        <div className="pn-body">{children}</div>
      )}
    </section>
  );
}
