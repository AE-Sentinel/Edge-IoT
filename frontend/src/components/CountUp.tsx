import { useEffect, useRef, useState } from "react";

/* 숫자 변동: 이전 값에서 새 값까지 460ms 한 번(감속 곡선). 첫 표시는 값 그대로라 레이아웃이 흔들리지 않음.
 * 동작 줄이기 설정이면 즉시 교체. _maestro frontend/src/motion 의 useCountUp·CountUp을 옮김. */
export const COUNT_MS = 460;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - (1 - t) ** 3;

export function useCountUp(value: number, ms = COUNT_MS): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    const start = from.current;
    if (start === value || reduced()) {
      from.current = value;
      raf.current = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(raf.current);
    }
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      const v = start + (value - start) * ease(p);
      from.current = v;
      setShown(v);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value, ms]);
  return shown;
}

// 소수 자릿수는 목표 값 기준(12.6 → 1자리), 한국어 천 단위 쉼표, 고정폭 숫자
const decimals = (v: number) => (Number.isInteger(v) ? 0 : Math.min(3, String(v).split(".")[1]?.length ?? 0));

export function CountUp({ value, digits }: { value: number; digits?: number }) {
  const shown = useCountUp(value);
  const d = digits ?? decimals(value);
  const n = Number(shown.toFixed(d)) || 0; // easing 1 → 0 passes -0.x, which would print "-0"
  return <span className="num">{n.toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d })}</span>;
}
