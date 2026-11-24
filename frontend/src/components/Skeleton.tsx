import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

type Size = CSSProperties["width"];

/** 로딩 중 표시될 콘텐츠 위치를 미리 보여 주는 회색 블록. 스피너 대신 사용함(넉터 앱 Skeleton 이식).
 *  opacity만 1 ↔ 0.35로 700ms씩 변경(`.skel`). 동작 줄이기 설정에서는 정지함. */
export function Skel({ w = "100%", h = 14, r }: { w?: Size; h?: Size; r?: CSSProperties["borderRadius"] }) {
  return <i className="skel" aria-hidden style={{ width: w, height: h, borderRadius: r }} />;
}

/** 로딩이 시작된 뒤 지난 초. active가 false면 0. */
export function useElapsed(active: boolean): number {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    setSec(0);
    if (!active) return;
    const t0 = Date.now();
    const id = setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [active]);
  return sec;
}

/** 오래 걸리는 조회의 안내 문구: 2초가 지나야 표시(대부분은 저장본으로 바로 끝남).
 *  경과 초는 매초 바뀌므로 스크린리더에서 숨김. */
export const slowNote = (sec: number, what: string): ReactNode =>
  sec >= 2 ? (
    <>
      {what} 조회 중 · 보통 10~15초<span aria-hidden> · {sec}초 경과</span>
    </>
  ) : null;

const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** 실제 콘텐츠 배치를 따른 스켈레톤 묶음. 블록은 스크린리더에서 숨기고 label 하나만 읽힘.
 *  rows: 목록 행 · tiles: 해양 실측 값 칸 · summary: 요약 줄 + 선박 행 · table: 표 · cards: 사이드바 선박 카드 */
export function Skeleton({
  variant = "rows",
  count = 3,
  cols = 5,
  label = "불러오는 중",
  note,
}: {
  variant?: "rows" | "tiles" | "summary" | "table" | "cards";
  count?: number;
  cols?: number;
  label?: string;
  /** 보이는 진행 안내(조회 대상·경과 시간). 있으면 스크린리더도 이 문구를 읽음. */
  note?: ReactNode;
}) {
  return (
    <div className={`skel-group skel-group--${variant}`} role="status" aria-busy>
      {note ? <p className="skel-note">{note}</p> : <span className="sr-only">{label}</span>}
      {variant === "rows" &&
        times(count, (i) => (
          <div key={i} className="skel-row">
            <Skel w="20%" />
            <Skel w="52%" h={16} />
            <Skel w="14%" />
          </div>
        ))}
      {variant === "tiles" && (
        <>
          <Skel w="62%" />
          <Skel w="84%" h={22} />
          <div className="skel-tiles">{times(6, (i) => <Skel key={i} h={64} r="var(--r-sm)" />)}</div>
        </>
      )}
      {variant === "summary" && (
        <>
          <Skel w="78%" h={18} />
          <Skel w="46%" />
          {times(count, (i) => (
            <div key={i} className="skel-row">
              <Skel w="44%" h={16} />
              <Skel w="22%" />
            </div>
          ))}
        </>
      )}
      {variant === "table" &&
        times(count + 1, (r) => (
          <div key={r} className="skel-trow" style={{ "--cols": cols } as CSSProperties}>
            {times(cols, (c) => (
              <Skel key={c} w={r === 0 ? "48%" : c === 0 ? "80%" : "62%"} h={r === 0 ? 12 : 16} />
            ))}
          </div>
        ))}
      {variant === "cards" &&
        times(count, (i) => (
          <div key={i} className="skel-card">
            <Skel w="62%" h={18} />
            <Skel w="40%" />
            <Skel w="30%" />
          </div>
        ))}
    </div>
  );
}
