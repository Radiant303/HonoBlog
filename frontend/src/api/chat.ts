import type { ApiErrorPayload } from "../common/api";
import { ChatFailure, toolLabels, type ChatEvent, type ChatInput, type ChatSource } from "../common/chat";

function isSource(item: unknown, position: number): item is ChatSource {
  if (!item || typeof item !== "object") return false;
  const { index, title, url, quote } = item as Partial<ChatSource>;
  if (index !== position + 1 || typeof title !== "string" || !title.trim() || typeof url !== "string" ||
    (quote !== undefined && typeof quote !== "string")) return false;
  const path = /^\/(posts|tags)\/([^/]+)$/.exec(url);
  if (!path) return false;
  try {
    const slug = decodeURIComponent(path[2]!);
    return /^[\p{L}\p{N}][\p{L}\p{N}._~-]*$/u.test(slug);
  } catch { return false; }
}

async function httpFailure(response: Response) {
  const payload = await response.json().catch(() => null) as ApiErrorPayload | null;
  const limited = response.status === 429;
  const code = limited ? "RATE_LIMITED" : payload?.code ?? "HTTP_ERROR";
  const retryable = limited || (payload?.retryable ?? (response.status >= 500 && code !== "MODEL_NOT_CONFIGURED"));
  return new ChatFailure(code, payload?.message || (limited ? "提问过于频繁，请稍后再试。" : "问答服务暂时不可用。"),
    retryable, response.status, payload?.requestId ?? response.headers.get("x-request-id") ?? undefined);
}

export async function* streamChat(input: ChatInput, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const response = await fetch("/api/chat", {
    method: "POST", signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw await httpFailure(response);
  const requestId = response.headers.get("x-request-id") ?? undefined;
  const invalid = () => new ChatFailure("INVALID_RESPONSE", "无法识别回复格式，请重试。", true, response.status, requestId);
  const interrupted = () => new ChatFailure("INTERRUPTED", "回复中断，请重试。", true, response.status, requestId);
  if (!response.headers.get("content-type")?.toLowerCase().startsWith("application/x-ndjson")) {
    void response.body?.cancel().catch(() => {});
    throw invalid();
  }
  if (!response.body) throw interrupted();

  let sourcesReceived = false, hasText = false;
  function parse(line: string, last: boolean): ChatEvent {
    let event: Record<string, unknown>;
    try { event = JSON.parse(line); }
    catch { throw last ? interrupted() : invalid(); }
    if (!event || typeof event !== "object") throw invalid();
    const { type, name, status, count, items, text, code, message, retryable } = event;
    switch (type) {
      case "thinking":
        if (sourcesReceived || (event.kind !== "process" && event.kind !== "summary") || typeof text !== "string" || !text) break;
        return { type, kind: event.kind, text };
      case "thinking_reset":
        if (sourcesReceived) break;
        return { type };
      case "tool":
        if (sourcesReceived || typeof name !== "string" || !Object.hasOwn(toolLabels, name)) break;
        if (status === "error") return { type, name: name as keyof typeof toolLabels, status };
        if (status === "ok" && typeof count === "number" && Number.isSafeInteger(count) && count >= 0) {
          return { type, name: name as keyof typeof toolLabels, status, count };
        }
        break;
      case "sources":
        if (sourcesReceived || !Array.isArray(items) || !items.every(isSource)) break;
        sourcesReceived = true;
        return { type, items };
      case "text":
        if (!sourcesReceived || typeof text !== "string") break;
        hasText ||= Boolean(text.trim());
        return { type, text };
      case "done":
        if (hasText && (status === "conversation" || status === "answer" || status === "catalog" || status === "insufficient" || status === "clarify")) {
          return { type, status };
        }
        break;
      case "error":
        if (typeof code === "string" && typeof message === "string" && typeof retryable === "boolean") {
          throw new ChatFailure(code, message, retryable, response.status, requestId);
        }
    }
    throw invalid();
  }

  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  try {
    signal.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split("\n");
      pending = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = parse(line, done);
        yield event;
        if (event.type === "done") return;
      }
      if (done) throw interrupted();
    }
  } catch (error) {
    if (signal.aborted || error instanceof ChatFailure) throw error;
    throw interrupted();
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}
