import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { EVENT_FETCH_LIMIT } from "./stats";
import type { EventRecord } from "./types";

/** 주의·위험 이벤트 최신 200건. 통계·리포트 화면 공용. */
export function useAbnormalEvents() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEvents(await api.listEvents({ riskLevel: "ABNORMAL", limit: EVENT_FETCH_LIMIT }));
      setAt(new Date().toISOString());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "이벤트 조회 실패");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { events, loading, error, at, reload: load };
}
