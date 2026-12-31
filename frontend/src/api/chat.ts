import { apiMessage } from "../common/i18n/errors";
import { browserMessages } from "../common/i18n";
import type { ApiErrorPayload } from "../common/api";
import { ChatFailure, toolLabels, type ChatEvent, type ChatInput, type ChatLink } from "../common/chat";
import { isPostSlug } from "@honoblog/markdown/characters";

function isLink(item: unknown): item is ChatLink {
  if (!item || typeof item !== "object") return false;
  const { title, url } = item as Partial<ChatLink>;
  if (typeof title !== "string" || !title.trim() || typeof url !== "string") return false;
  const prefix = "/posts/";
  if (!url.startsWith(prefix)) return false;
  try {
    return isPostSlug(decodeURIComponent(url.slice(prefix.length)));
  } catch {
    return false;
  }
}

function invalidResponseError(status: number, requestId?: string): ChatFailure {
  return new ChatFailure("INVALID_RESPONSE", browserMessages().invalidReply, true, status, requestId);
}

function interruptedStreamError(status: number, requestId?: string): ChatFailure {
  return new ChatFailure("INTERRUPTED", browserMessages().interrupted, true, status, requestId);
}

async function createHttpFailure(response: Response): Promise<ChatFailure> {
  const payload = await response.json().catch(() => null) as ApiErrorPayload | null;
  const isRateLimited = response.status === 429;
  const code = payload?.code ?? (isRateLimited ? "RATE_LIMITED" : "HTTP_ERROR");
  const retryable = payload?.retryable ?? (isRateLimited || (response.status >= 500 && code !== "MODEL_NOT_CONFIGURED"));
  const fallbackMessage = isRateLimited ? browserMessages().rateLimit : browserMessages().chatUnavailable;
  const requestId = payload?.requestId ?? response.headers.get("x-request-id") ?? undefined;
  return new ChatFailure(code, apiMessage(code, payload?.message || fallbackMessage), retryable, response.status, requestId);
}

/**
 * 按 NDJSON 单行 JSON 解码问答事件并校验事件先后顺序。
 * 撤回正文会重置已输出状态；只有出现过非空白正文后才能接收 `done`。
 */
export class ChatEventDecoder {
  private hasStartedText = false;
  private hasVisibleText = false;

  constructor(private readonly context: { status: number; requestId?: string }) {}

  private invalid(): ChatFailure {
    return invalidResponseError(this.context.status, this.context.requestId);
  }

  private interrupted(): ChatFailure {
    return interruptedStreamError(this.context.status, this.context.requestId);
  }

  /**
   * 解析一行 NDJSON 事件。
   * @param line 单行 JSON 文本，不包含换行符。
   * @param isFinal 是否为连接结束后的最后一个数据块；最后一块中的不完整 JSON 视为流中断。
   * @returns 校验通过并带明确类型的问答事件。
   * @throws {ChatFailure} JSON 非法、字段类型不符、事件顺序错误或收到模型错误事件时抛出。
   */
  parse(line: string, isFinal: boolean): ChatEvent {
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      throw isFinal ? this.interrupted() : this.invalid();
    }
    if (!event || typeof event !== "object") throw this.invalid();

    const { type, name, status, count, links, text, code, message, retryable } = event;
    switch (type) {
      case "thinking": {
        if (this.hasStartedText || (event.kind !== "process" && event.kind !== "summary")) throw this.invalid();
        if (typeof text !== "string" || text === "") throw this.invalid();
        return { type, kind: event.kind, text };
      }
      case "thinking_reset": {
        if (this.hasStartedText) throw this.invalid();
        return { type };
      }
      case "tool": {
        if (this.hasStartedText || typeof name !== "string" || !Object.hasOwn(toolLabels, name)) throw this.invalid();
        if (status === "error") return { type, name: name as keyof typeof toolLabels, status };
        if (status !== "ok" || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
          throw this.invalid();
        }
        return { type, name: name as keyof typeof toolLabels, status, count };
      }
      case "text": {
        if (typeof text !== "string") throw this.invalid();
        this.hasStartedText = true;
        if (text.trim() !== "") this.hasVisibleText = true;
        return { type, text };
      }
      case "text_reset": {
        if (!this.hasStartedText) throw this.invalid();
        this.hasStartedText = false;
        this.hasVisibleText = false;
        return { type };
      }
      case "done": {
        if (!this.hasVisibleText || (status !== "conversation" && status !== "answer")) throw this.invalid();
        if (Array.isArray(links)) return { type, status, links: links.filter(isLink) };
        return { type, status };
      }
      case "error": {
        if (typeof code === "string" && typeof message === "string" && typeof retryable === "boolean") {
          throw new ChatFailure(code, apiMessage(code, message), retryable, this.context.status, this.context.requestId);
        }
        throw this.invalid();
      }
      default:
        throw this.invalid();
    }
  }
}

/**
 * 发起一次文章问答并逐行解码 NDJSON 事件流。
 * 事件顺序必须符合协议；流结束但尚未收到 done 时视为中断。
 * @param input 本轮问题、历史消息和可选的当前文章 slug。
 * @param signal 用于取消请求和读取器的 AbortSignal。
 * @returns 依次产出思考、工具、正文、重置和完成事件。
 * @throws {ChatFailure} HTTP 错误、内容类型不符、事件无效或流中断时抛出。
 * @throws 请求取消时传递取消原因。建立连接失败时传递 `fetch` 抛出的错误。
 */
export async function* streamChat(input: ChatInput, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const response = await fetch("/api/chat", {
    method: "POST",
    signal,
    credentials: "same-origin",
    redirect: "error",
    referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw await createHttpFailure(response);

  const requestId = response.headers.get("x-request-id") ?? undefined;
  if (!response.headers.get("content-type")?.toLowerCase().startsWith("application/x-ndjson")) {
    void response.body?.cancel().catch(() => {});
    throw invalidResponseError(response.status, requestId);
  }
  if (!response.body) throw interruptedStreamError(response.status, requestId);

  const eventDecoder = new ChatEventDecoder({ status: response.status, requestId });
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const byteDecoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  try {
    signal.throwIfAborted();
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      pending += byteDecoder.decode(value, { stream: !done });
      const lines = pending.split("\n");
      // 非末尾块必须保留最后一段未换行尾行；末尾块不再弹出行，确保没有换行符的末行也会解析。
      if (done) pending = "";
      else pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = eventDecoder.parse(line, done);
        yield event;
        if (event.type === "done") return;
      }
      if (done) throw interruptedStreamError(response.status, requestId);
    }
  } catch (error) {
    if (signal.aborted || error instanceof ChatFailure) throw error;
    throw interruptedStreamError(response.status, requestId);
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}
