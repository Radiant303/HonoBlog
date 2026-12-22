import { setTimeout as wait } from "node:timers/promises";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, ProviderResponse } from "@earendil-works/pi-ai";
import { ChatError, type ChatMetrics } from "../../common/chat";
import type { AnswerStream } from "./answer";
import type { ThinkingStream } from "./thinking";

const transientStatuses = new Set([408, 409, 429, 500, 502, 503, 504]);
const maxRetries = 3;
const maxModelCalls = 50;
const connectionErrorPattern = /\b(?:APIConnection(?:Timeout)?Error|ConnectionError|Timeout(?:Error)?|timed out|fetch failed|failed to fetch|network[ _]error)\b/i;
const socketErrorPattern = /\b(?:connection (?:failed|reset|closed|refused|error)|socket hang up|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|ENETUNREACH|EAI_AGAIN|UND_ERR_(?:CONNECT_TIMEOUT|HEADERS_TIMEOUT|BODY_TIMEOUT|SOCKET))\b/i;
const chineseConnectionErrorPattern = /连接(?:失败|超时|中断)|请求超时/;
const upstreamStatusPattern = /^(?:HTTP\s+|\w+ API error \()?(\d{3})\b/i;

function isTransientFailure(error: unknown, response?: ProviderResponse): boolean {
  if (error instanceof ChatError) return false;
  const failure = error as {
    status?: number;
    statusCode?: number;
    code?: string;
    name?: string;
    message?: string;
  } | undefined;
  const status = response?.status ?? failure?.status ?? failure?.statusCode;
  if (typeof status === "number" && status >= 400) return transientStatuses.has(status);

  // 部分适配器会把连接失败作为最后一个流事件上报，不带 HTTP 状态码。
  const message = typeof error === "string" ? error : failure?.message ?? "";
  const statusMatch = upstreamStatusPattern.exec(message);
  if (statusMatch) return transientStatuses.has(Number(statusMatch[1]));
  const text = [failure?.name, failure?.code, message].join(" ");
  return connectionErrorPattern.test(text) || socketErrorPattern.test(text) || chineseConnectionErrorPattern.test(text);
}

function parseRetryAfterMs(value?: string): number {
  if (value === undefined || value === "") return 0;
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * 1000;
  return Math.max(0, Date.parse(value) - Date.now()) || 0;
}

function recordUsage(call: ChatMetrics["models"][number], message: AssistantMessage): void {
  const usage = message.usage;
  if (!usage) return;
  const input = usage.input + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
  if (Number.isSafeInteger(input) && input > 0 && Number.isSafeInteger(usage.output) && usage.output >= 0) {
    call.input = input;
    call.output = usage.output;
    call.cacheRead = usage.cacheRead;
    call.cacheWrite = usage.cacheWrite;
    call.source = "provider";
  }
}

/**
 * 包装模型流式调用，只对单次供应商请求中的瞬时失败做静默重试。
 * 重试前会重置正文流；已被工具调用消费过的流不会重放工具。
 * @param stream 底层模型流函数。
 * @param metrics 本轮调用指标记录，每次尝试都会追加一条模型调用记录。
 * @param signal 取消信号，取消后立即终止重试和等待。
 * @param deadline 整轮问答截止时间，使用 Date.now() 时间戳。
 * @param thinking 思考流管理器，每次尝试使用独立的事件处理器。
 * @param answer 正文流管理器，工具调用开始或非成功停止时重置。
 * @returns 具备静默重试能力的 StreamFn。
 * @throws {ChatError} 请求被取消、超过截止时间、超过模型调用预算或重试耗尽时抛出对应异常。
 */
export function withModelRetries(
  stream: StreamFn,
  metrics: ChatMetrics,
  signal: AbortSignal,
  deadline: number,
  thinking: ThinkingStream,
  answer: AnswerStream,
): StreamFn {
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
        const attempt = await stream(model, context, {
          ...options,
          maxTokens: model.maxTokens,
          maxRetries: 0,
          onResponse: (info) => { response = info; },
          onProviderStreamEvent: thinking.forAttempt(),
        });
        // 在 result() 返回前读取规范化增量；Pi 只通过 result() 消费被接受的那次结果，工具不会重放。
        let hasToolCall = false;
        for await (const event of attempt) {
          signal.throwIfAborted();
          if (event.type === "toolcall_start") {
            hasToolCall = true;
            answer.reset();
          } else if (event.type === "text_delta" && !hasToolCall) {
            answer.append(event.delta);
          }
        }

        const message = await attempt.result();
        recordUsage(call, message);
        const isFailed = message.stopReason === "error" || message.stopReason === "aborted";
        if (message.stopReason !== "stop" || message.content.some((part) => part.type === "toolCall")) {
          answer.reset();
        }
        if (!isFailed || !isTransientFailure(message.errorMessage, response)) return attempt;
      } catch (error) {
        answer.reset();
        if (!isTransientFailure(error, response)) throw error;
      } finally {
        answer.stop();
        call.elapsedMs = Date.now() - start;
      }

      signal.throwIfAborted();
      const delay = Math.max(250 * 2 ** retry, parseRetryAfterMs(response?.headers["retry-after"]));
      if (retry >= maxRetries || metrics.models.length >= maxModelCalls || Date.now() + delay >= deadline) {
        throw new ChatError("MODEL_UNAVAILABLE");
      }
      await wait(delay, undefined, { signal });
    }
  };
}
