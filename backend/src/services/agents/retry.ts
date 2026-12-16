import { setTimeout as wait } from "node:timers/promises";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, ProviderResponse } from "@earendil-works/pi-ai";
import { ChatError, type ChatMetrics } from "../../common/chat";
import type { AnswerStream } from "./answer";
import type { ThinkingStream } from "./thinking";

const transientStatuses = new Set([408, 409, 429, 500, 502, 503, 504]);
const maxRetries = 3;
const maxModelCalls = 50;

function transient(error: unknown, response?: ProviderResponse) {
  if (error instanceof ChatError) return false;
  const failure = error as { status?: number; statusCode?: number; code?: string; name?: string; message?: string } | undefined;
  const status = response?.status ?? failure?.status ?? failure?.statusCode;
  if (status && status >= 400) return transientStatuses.has(status);
  // Some adapters report connection failures as a final stream event, without an HTTP status.
  const message = typeof error === "string" ? error : failure?.message ?? "";
  const upstreamStatus = /^(?:HTTP\s+|\w+ API error \()?(\d{3})\b/i.exec(message);
  if (upstreamStatus) return transientStatuses.has(Number(upstreamStatus[1]));
  const text = [failure?.name, failure?.code, message].join(" ");
  return /\b(?:APIConnection(?:Timeout)?Error|ConnectionError|Timeout(?:Error)?|timed out|fetch failed|failed to fetch|network[ _]error)\b/i.test(text)
    || /\b(?:connection (?:failed|reset|closed|refused|error)|socket hang up|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENETUNREACH|EAI_AGAIN|UND_ERR_(?:CONNECT_TIMEOUT|HEADERS_TIMEOUT|BODY_TIMEOUT|SOCKET))\b/i.test(text)
    || /连接(?:失败|超时|中断)|请求超时/.test(text);
}

function retryAfter(value?: string) {
  if (!value) return 0;
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * 1000;
  return Math.max(0, Date.parse(value) - Date.now()) || 0;
}

function recordUsage(call: ChatMetrics["models"][number], message: AssistantMessage) {
  const usage = message.usage;
  if (!usage) return;
  const input = usage.input + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
  if (Number.isSafeInteger(input) && input > 0 && Number.isSafeInteger(usage.output) && usage.output >= 0) {
    Object.assign(call, { input, output: usage.output, cacheRead: usage.cacheRead, cacheWrite: usage.cacheWrite, source: "provider" });
  }
}

// Read normalized deltas here, before result() resolves. Pi consumes the completed
// message via result() only for the accepted attempt, so tools are never replayed.
export function withModelRetries(stream: StreamFn, metrics: ChatMetrics, signal: AbortSignal, deadline: number,
  thinking: ThinkingStream, answer: AnswerStream): StreamFn {
  return async (model, context, options) => {
    for (let retry = 0; ; retry++) {
      signal.throwIfAborted();
      const start = Date.now();
      if (start >= deadline) throw new ChatError("TIMEOUT");
      if (metrics.models.length >= maxModelCalls) throw new ChatError("BUDGET_EXCEEDED");
      const call: ChatMetrics["models"][number] = { elapsedMs: 0, input: null, output: null, source: "unavailable" };
      metrics.models.push(call);
      let response: ProviderResponse | undefined;
      try {
        const attempt = await stream(model, context, { ...options, maxTokens: model.maxTokens, maxRetries: 0, onResponse: info => { response = info; },
          onProviderStreamEvent: thinking.forAttempt() });
        let hasTool = false;
        for await (const event of attempt) {
          signal.throwIfAborted();
          if (event.type === "toolcall_start") {
            hasTool = true;
            answer.reset();
          } else if (event.type === "text_delta" && !hasTool) {
            answer.append(event.delta);
          }
        }
        const message = await attempt.result();
        recordUsage(call, message);
        const failed = message.stopReason === "error" || message.stopReason === "aborted";
        if (message.stopReason !== "stop" || message.content.some(part => part.type === "toolCall")) answer.reset();
        if (!failed || !transient(message.errorMessage, response)) return attempt;
      } catch (error) {
        answer.reset();
        if (!transient(error, response)) throw error;
      } finally {
        answer.stop();
        call.elapsedMs = Date.now() - start;
      }
      signal.throwIfAborted();
      const delay = Math.max(250 * 2 ** retry, retryAfter(response?.headers["retry-after"]));
      if (retry >= maxRetries || metrics.models.length >= maxModelCalls || Date.now() + delay >= deadline) {
        throw new ChatError("MODEL_UNAVAILABLE");
      }
      await wait(delay, undefined, { signal });
    }
  };
}
