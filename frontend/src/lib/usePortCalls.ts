import { useEffect, useState } from "react";
import { api } from "./api";
import type { PortCalls } from "./types";

const POLL_MS = 10 * 60 * 1000; // 서버 캐시 TTL과 같은 주기

/** 북항 재항 화물선(실데이터). 시연 모드는 조회하지 않음. */
export function usePortCalls(demo: boolean): { data: PortCalls | null; error: string | null } {
  const [data, setData] = useState<PortCalls | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (demo) return;
    let alive = true;
    const load = () =>
      api
        .portCalls()
        .then((d) => alive && (setData(d), setError(null)))
        .catch((e: Error) => alive && setError(e.message));
    load();
    const t = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [demo]);
  return { data, error };
}
