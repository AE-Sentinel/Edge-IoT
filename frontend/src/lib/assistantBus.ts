import type { AssistantFrame } from "./types";

/** Hands assistant frames and this tab's WebSocket connection id from the socket hook
 *  (mounted in AppLayout) to the chat panel without threading props through the dashboard. */
type Listener = (frame: AssistantFrame) => void;
const listeners = new Set<Listener>();
let connectionId: string | null = null;

export const assistantBus = {
  emit: (frame: AssistantFrame) => listeners.forEach((l) => l(frame)),
  subscribe: (l: Listener) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  setConnectionId: (id: string | null) => {
    connectionId = id;
  },
  connectionId: () => connectionId,
};

const KINDS = new Set(["assistant.start", "assistant.thinking", "assistant.progress", "assistant.delta", "assistant.done", "assistant.error"]);

/** Routes non-dashboard frames; returns true when the frame was consumed here. */
export function routeAssistantFrame(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (v.type === "ws.hello" && typeof v.connectionId === "string") {
    assistantBus.setConnectionId(v.connectionId);
    return true;
  }
  if (typeof v.type === "string" && KINDS.has(v.type) && typeof v.requestId === "string") {
    assistantBus.emit(value as AssistantFrame);
    return true;
  }
  return false;
}
