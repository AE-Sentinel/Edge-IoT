import { useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronDown, LoaderCircle, RotateCcw, SendHorizontal } from "lucide-react";
import { api } from "../lib/api";
import { assistantBus } from "../lib/assistantBus";

type Status = "pending" | "streaming" | "done" | "error";
interface Step {
  label: string;
  done: boolean;
}
interface Turn {
  id: string;
  question: string;
  askedAt: number;
  answer: string;
  answeredAt?: number;
  thinking: string[]; // one segment per model turn
  newSegment: boolean; // next thinking frame starts a new segment (after a tool step or answer text)
  steps: Step[];
  status: Status;
  notice?: string | null;
  open?: boolean; // user override of the thinking block; undefined = open while running
}

const SUGGESTIONS = [
  "지금 위험하거나 주의 단계인 계류삭이 있나요?",
  "현재 부산항 바람과 조위는 어떤가요?",
  "최근 경보 3건을 요약해 주세요.",
  "스냅백 위험 반경 안 인원 대피 절차는?",
];
const NO_FRAME_TIMEOUT_MS = 120_000; // reconnects drop frames bound for the old connection id
const STICK_PX = 80; // follow new text only while the reader is near the bottom

// 시연 모드 예시 대화: 실제 응답 형식(사고 과정 → 조회 단계 → 답변)을 보여 주기 위한 고정 데이터
const DEMO_TURN: Turn = {
  id: "demo",
  question: "지금 바람 기준으로 도선이 가능한가요?",
  askedAt: Date.parse("2026-11-24T02:40:00+09:00"),
  answeredAt: Date.parse("2026-11-24T02:40:12+09:00"),
  thinking: ["해양 실측과 위험 반경을 동시에 조회하겠습니다.", "결과를 도선 중단 기준과 비교해 간결하게 정리합니다."],
  newSegment: false,
  steps: [
    { label: "부산항 해양 실측 조회 중", done: true },
    { label: "스냅백 위험 반경 조회 중", done: true },
  ],
  answer:
    "부산 조위관측소 02:30 관측 기준 풍속 12.6 m/s, 최대순간풍속 16.2 m/s입니다.\n" +
    "- 도선 중단 기준(15 m/s)에는 못 미치지만 순간풍속이 기준을 넘어 '근접' 단계입니다.\n" +
    "- 현재 활성 위험 반경은 없습니다.\n" +
    "도선 여부는 도선사회 공지와 함께 관제사가 최종 판단하십시오.",
  status: "done",
};

// crypto.randomUUID needs a secure context (HTTPS/localhost); getRandomValues works everywhere.
const newId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const stepName = (label: string) => label.replace(/ 중$/, "").replace(/ 조회$/, "");
const isRunning = (t: Turn) => t.status === "pending" || t.status === "streaming";

/** 사고 과정 접힘 요약: "2단계 · 부산항 해양 실측, 스냅백 위험 반경 조회" */
function summary(t: Turn) {
  if (!t.steps.length) return "사고 과정";
  const lookup = t.steps.every((s) => / 조회 중$/.test(s.label)) ? " 조회" : "";
  return `${t.steps.length}단계 · ${t.steps.map((s) => stepName(s.label)).join(", ")}${lookup}`;
}

function Thinking({ t, onToggle }: { t: Turn; onToggle: () => void }) {
  const running = isRunning(t);
  const open = t.open ?? running;
  if (!t.thinking.length && !t.steps.length) return null;
  return (
    <div className={open ? "think is-open" : "think"}>
      <button type="button" className="think-head" aria-expanded={open} onClick={onToggle}>
        {running ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Check size={16} aria-hidden />}
        <span>{running ? "사고 과정 · 진행 중" : summary(t)}</span>
        <ChevronDown size={16} className="think-chev" aria-hidden />
      </button>
      {open && (
        <div className="think-body">
          {t.thinking.map((seg, i) => (
            <p key={i} className="think-text">
              {seg}
            </p>
          ))}
          {t.steps.length > 0 && (
            <ol className="think-steps">
              {t.steps.map((s, i) => (
                <li key={i} className={s.done ? "is-done" : "is-running"}>
                  {s.done ? <Check size={14} aria-hidden /> : <LoaderCircle size={14} className="spin" aria-hidden />}
                  {stepName(s.label)}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

/** AI 대응 가이드 대화(메신저형): 질문은 REST, 답변·사고 과정·조회 단계는 WebSocket assistant.* 프레임으로 받아 표시. */
export function AssistantChat({ demo }: { demo: boolean }) {
  const [conversationId, setConversationId] = useState(newId);
  const [turns, setTurns] = useState<Turn[]>(() => (demo ? [DEMO_TURN] : []));
  const [input, setInput] = useState("");
  const timers = useRef(new Map<string, number>());
  const thread = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const busy = turns.some(isRunning);

  const patch = (id: string, fn: (t: Turn) => Partial<Turn>) =>
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)));
  const allDone = (steps: Step[]) => steps.map((s) => ({ ...s, done: true }));

  const arm = (id: string) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      window.setTimeout(
        () => patch(id, (t) => ({ status: "error", steps: allDone(t.steps), notice: "응답이 없습니다. 다시 질문하십시오." })),
        NO_FRAME_TIMEOUT_MS,
      ),
    );
  };
  const disarm = (id: string) => window.clearTimeout(timers.current.get(id));

  useEffect(
    () =>
      assistantBus.subscribe((f) => {
        setTurns((prev) =>
          prev.map((t): Turn => {
            if (t.id !== f.requestId) return t;
            switch (f.type) {
              case "assistant.start":
                return { ...t, status: "streaming" };
              case "assistant.thinking": {
                const thinking =
                  t.newSegment || !t.thinking.length ? [...t.thinking, f.text] : [...t.thinking.slice(0, -1), t.thinking[t.thinking.length - 1] + f.text];
                return { ...t, status: "streaming", thinking, newSegment: false };
              }
              case "assistant.progress":
                return { ...t, status: "streaming", newSegment: true, steps: [...allDone(t.steps), { label: f.label, done: false }] };
              case "assistant.delta":
                return { ...t, status: "streaming", newSegment: true, steps: allDone(t.steps), answer: t.answer + f.text };
              case "assistant.done":
                return { ...t, status: "done", steps: allDone(t.steps), answer: f.answer || t.answer, answeredAt: Date.now(), notice: f.notice };
              case "assistant.error":
                return { ...t, status: "error", steps: allDone(t.steps), answeredAt: Date.now(), notice: f.message };
              default:
                return t;
            }
          }),
        );
        if (f.type === "assistant.done" || f.type === "assistant.error") disarm(f.requestId);
        else arm(f.requestId);
      }),
    [],
  );
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => {
    const el = thread.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [turns]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy || demo) return;
    const id = newId();
    stick.current = true; // the asker wants to see the answer
    setTurns((prev) => [...prev, { id, question: q, askedAt: Date.now(), answer: "", thinking: [], newSegment: false, steps: [], status: "pending" }]);
    setInput("");
    const connectionId = assistantBus.connectionId();
    if (!connectionId) {
      patch(id, () => ({ status: "error", notice: "실시간 연결을 기다리는 중입니다. 잠시 후 다시 질문하십시오." }));
      return;
    }
    arm(id);
    try {
      await api.assistantAsk({ conversationId, requestId: id, connectionId, message: q });
    } catch (e) {
      disarm(id);
      patch(id, () => ({ status: "error", notice: e instanceof Error ? e.message : "질문을 보내지 못했습니다." }));
    }
  };

  const reset = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    setTurns([]);
    setConversationId(newId());
  };

  return (
    <div className="msgr">
      <div className="msgr-head">
        <span>
          대화
          {demo && <em className="msgr-tag">예시</em>}
        </span>
        {!demo && turns.length > 0 && (
          <button type="button" className="btn-sm btn-icon" onClick={reset} disabled={busy}>
            <RotateCcw size={16} aria-hidden /> 새 대화
          </button>
        )}
      </div>

      <div
        className="msgr-thread"
        ref={thread}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
        }}
      >
        {turns.length === 0 && (
          <p className="msgr-empty">계류삭, 경보, 해양 상황을 물어보십시오. 답변은 조회한 데이터와 기준 시각을 함께 보여 줍니다.</p>
        )}
        {turns.map((t) => (
          <div key={t.id} className="msgr-turn">
            <div className="msg msg--me">
              <p className="bubble">{t.question}</p>
              <time className="msg-time">{hhmm(t.askedAt)}</time>
            </div>
            <div className="msg msg--ai">
              <span className="msg-avatar" aria-hidden>
                <Bot size={18} />
              </span>
              <div className="msg-body">
                <span className="msg-name">
                  AI 대응 가이드
                  {t.answeredAt && <time className="msg-time">{hhmm(t.answeredAt)}</time>}
                </span>
                <Thinking t={t} onToggle={() => patch(t.id, (x) => ({ open: !(x.open ?? isRunning(x)) }))} />
                {!t.answer && !t.thinking.length && !t.steps.length && isRunning(t) && (
                  <span className="typing" role="status" aria-label="답변 준비 중">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                {t.answer && <p className="msg-text">{t.answer}</p>}
                {t.notice && <p className={t.status === "error" ? "ai-error" : "ai-note"}>{t.notice}</p>}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="msgr-suggest" aria-label="추천 질문">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" className="ai-chip" onClick={() => ask(s)} disabled={busy || demo}>
            {s}
          </button>
        ))}
      </div>
      <form
        className="msgr-input"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <textarea
          className="input"
          rows={1}
          maxLength={1000}
          value={input}
          disabled={demo}
          placeholder={demo ? "시연 모드에서는 질문할 수 없습니다" : "메시지 입력 (Enter 전송, Shift+Enter 줄바꿈)"}
          aria-label="AI 대응 가이드에 질문"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // isComposing/229: the Enter that confirms a Korean syllable must not send
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              void ask(input);
            }
          }}
        />
        <button type="submit" className="msgr-send" aria-label="보내기" disabled={demo || busy || !input.trim()}>
          <SendHorizontal size={18} aria-hidden />
        </button>
      </form>
      <p className="ai-note">
        {demo
          ? "시연 모드에서는 AI 대화를 사용할 수 없습니다. 로그인한 관제 화면에서 질문할 수 있습니다."
          : "답변은 조회 데이터 기준이며 최종 판단은 관제사가 합니다."}
      </p>
    </div>
  );
}
