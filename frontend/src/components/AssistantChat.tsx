import { useEffect, useRef, useState } from "react";
import { RotateCcw, SendHorizontal } from "lucide-react";
import { api } from "../lib/api";
import { assistantBus } from "../lib/assistantBus";

type Status = "pending" | "streaming" | "done" | "error";
interface Turn {
  id: string;
  question: string;
  answer: string;
  progress: string | null;
  status: Status;
  notice?: string | null;
}

const SUGGESTIONS = [
  "지금 위험하거나 주의 단계인 계류삭이 있나요?",
  "현재 부산항 바람과 조위는 어떤가요?",
  "최근 경보 3건을 요약해 주세요.",
  "스냅백 위험 반경 안 인원 대피 절차는?",
];
const NO_FRAME_TIMEOUT_MS = 120_000; // reconnects drop frames bound for the old connection id

// crypto.randomUUID needs a secure context (HTTPS/localhost); getRandomValues works everywhere.
const newId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/** AI 대응 가이드 대화: 질문은 REST로 보내고 답변은 WebSocket assistant.* 프레임으로 받아 스트리밍 표시. */
export function AssistantChat({ demo }: { demo: boolean }) {
  const [conversationId, setConversationId] = useState(newId);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const timers = useRef(new Map<string, number>());
  const end = useRef<HTMLDivElement>(null);
  const busy = turns.some((t) => t.status === "pending" || t.status === "streaming");

  const patch = (id: string, fn: (t: Turn) => Partial<Turn>) =>
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)));

  const arm = (id: string) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      window.setTimeout(() => patch(id, () => ({ status: "error", notice: "응답이 없습니다. 다시 질문하십시오." })), NO_FRAME_TIMEOUT_MS),
    );
  };
  const disarm = (id: string) => window.clearTimeout(timers.current.get(id));

  useEffect(
    () =>
      assistantBus.subscribe((f) => {
        setTurns((prev) => {
          if (!prev.some((t) => t.id === f.requestId)) return prev;
          return prev.map((t) => {
            if (t.id !== f.requestId) return t;
            switch (f.type) {
              case "assistant.start":
                return { ...t, status: "streaming" };
              case "assistant.progress":
                return { ...t, status: "streaming", progress: f.label };
              case "assistant.delta":
                return { ...t, status: "streaming", progress: null, answer: t.answer + f.text };
              case "assistant.done":
                return { ...t, status: "done", progress: null, answer: f.answer || t.answer, notice: f.notice };
              case "assistant.error":
                return { ...t, status: "error", progress: null, notice: f.message };
            }
          });
        });
        if (f.type === "assistant.done" || f.type === "assistant.error") disarm(f.requestId);
        else arm(f.requestId);
      }),
    [],
  );
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => end.current?.scrollIntoView({ block: "nearest" }), [turns]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const id = newId();
    setTurns((prev) => [...prev, { id, question: q, answer: "", progress: "질문 전송 중", status: "pending" }]);
    setInput("");
    const connectionId = assistantBus.connectionId();
    if (!connectionId) {
      patch(id, () => ({ status: "error", progress: null, notice: "실시간 연결을 기다리는 중입니다. 잠시 후 다시 질문하십시오." }));
      return;
    }
    arm(id);
    try {
      await api.assistantAsk({ conversationId, requestId: id, connectionId, message: q });
    } catch (e) {
      disarm(id);
      patch(id, () => ({ status: "error", progress: null, notice: e instanceof Error ? e.message : "질문을 보내지 못했습니다." }));
    }
  };

  const reset = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    setTurns([]);
    setConversationId(newId());
  };

  if (demo) {
    return <p className="ai-note">시연 모드에서는 AI 대화를 사용할 수 없습니다. 로그인한 관제 화면에서 질문할 수 있습니다.</p>;
  }

  return (
    <div className="ai-chat">
      {turns.length === 0 ? (
        <div className="ai-suggest" aria-label="추천 질문">
          {SUGGESTIONS.map((s) => (
            <button key={s} className="ai-chip" onClick={() => ask(s)} disabled={busy}>
              {s}
            </button>
          ))}
        </div>
      ) : (
        <div className="ai-thread" aria-live="polite">
          {turns.map((t) => (
            <div key={t.id} className="ai-turn">
              <p className="ai-q">{t.question}</p>
              {(t.answer || t.progress) && (
                <p className="ai-a">
                  {t.answer}
                  {t.progress && <span className="ai-progress">{t.progress}…</span>}
                </p>
              )}
              {t.notice && <p className={t.status === "error" ? "ai-error" : "ai-note"}>{t.notice}</p>}
            </div>
          ))}
          <div ref={end} />
        </div>
      )}
      <form
        className="ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <textarea
          className="input ai-input"
          rows={2}
          maxLength={1000}
          value={input}
          placeholder="계류삭·경보·해양 상황을 질문하십시오"
          aria-label="AI 대응 가이드에 질문"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask(input);
            }
          }}
        />
        <div className="ai-actions">
          <span className="ai-hint">답변은 조회 데이터 기준이며 최종 판단은 관제사가 합니다.</span>
          {turns.length > 0 && (
            <button type="button" className="btn-sm btn-icon" onClick={reset} disabled={busy}>
              <RotateCcw size={16} aria-hidden /> 새 대화
            </button>
          )}
          <button type="submit" className="btn-sm btn-icon" disabled={busy || !input.trim()}>
            <SendHorizontal size={16} aria-hidden /> 질문
          </button>
        </div>
      </form>
    </div>
  );
}
