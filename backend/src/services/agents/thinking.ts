import type { ChatEvent } from "../../common/chat";
import type { ModelProtocol } from "../../common/models";
import { asciiLower, isAsciiWordChar } from "../../utils/text";

type Delta = Extract<ChatEvent, { type: "thinking" }>;

const maxThinkingLength = 8192;
const sensitiveMarkers = [
  "apikey", "api_key", "api key", "api-key", "session_secret", "系统提示词",
  "system prompt", "thinkingsignature", "resultid", "<think>", "</think>",
];
const keyPrefix = "sk-";
const minimumKeyCharacters = 6;

function containsSensitiveContent(text: string): boolean {
  const sample = asciiLower(text);
  if (sensitiveMarkers.some(marker => sample.includes(marker))) return true;
  let index = sample.indexOf(keyPrefix);
  while (index >= 0) {
    const start = index + keyPrefix.length;
    const value = sample.slice(start, start + minimumKeyCharacters);
    if (value.length === minimumKeyCharacters && [...value].every(char => char === "-" || isAsciiWordChar(char))) {
      return true;
    }
    index = sample.indexOf(keyPrefix, start);
  }
  return false;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value !== null && typeof value === "object") return value as Record<string, unknown>;
  return undefined;
}

function extractSummaryText(parts: unknown[], protocol: "openai" | "gemini"): string {
  let text = "";
  for (const rawPart of parts) {
    const part = asRecord(rawPart);
    if (!part || part.redacted) continue;
    if (protocol === "gemini" && part.thought === true && typeof part.text === "string") text += part.text;
    if (protocol === "openai" && part.type === "reasoning.summary" && typeof part.summary === "string") text += part.summary;
  }
  return text;
}

/**
 * 从供应商原始事件中提取可公开的思考内容。
 * SDK 会把摘要和推理合并进同一事件，因此这里检查原始事件类型，只复制明确公开的文本字段。
 */
function extractThinkingDelta(protocol: ModelProtocol, raw: unknown): Delta | undefined {
  const event = asRecord(raw);
  if (!event || event.redacted) return undefined;
  let kind: Delta["kind"] = "process";
  let text: unknown;

  if (protocol === "openai") {
    if (!Array.isArray(event.choices)) return undefined;
    const delta = asRecord(asRecord(event.choices[0])?.delta);
    if (!delta || delta.redacted) return undefined;
    let summary = "";
    if (typeof delta.reasoning_summary === "string") {
      summary = delta.reasoning_summary;
    } else if (Array.isArray(delta.reasoning_details)) {
      summary = extractSummaryText(delta.reasoning_details, protocol);
    }
    if (summary !== "") kind = "summary";
    text = summary || delta.reasoning_content || delta.reasoning;
  } else if (protocol === "openai-responses") {
    if (event.type === "response.reasoning_summary_text.delta") {
      kind = "summary";
    } else if (event.type !== "response.reasoning_text.delta") {
      return undefined;
    }
    text = event.delta;
  } else if (protocol === "anthropic") {
    const delta = asRecord(event.delta);
    if (event.type !== "content_block_delta" || delta?.type !== "thinking_delta" || delta.redacted) return undefined;
    text = delta.thinking;
  } else if (protocol === "gemini") {
    if (!Array.isArray(event.candidates)) return undefined;
    const parts = asRecord(asRecord(event.candidates[0])?.content)?.parts;
    if (!Array.isArray(parts)) return undefined;
    kind = "summary";
    text = extractSummaryText(parts, protocol);
  }

  if (typeof text === "string" && text !== "") return { type: "thinking", kind, text };
  return undefined;
}

/**
 * 过滤并截断模型思考内容，处理重试时不同分块边界的重复前缀。
 */
export class ThinkingStream {
  private length = 0;
  private blocked = false;
  private lastSection?: Pick<Delta, "kind" | "text">;
  private tail = "";

  constructor(
    private protocol: ModelProtocol,
    private signal: AbortSignal,
    private emit: (event: ChatEvent) => void,
  ) {}

  /**
   * 创建单次模型尝试的事件处理器。
   * 新尝试会先暂存与上一段匹配的前缀，确认不是纯重放后再继续发送。
   * @returns 接收供应商原始事件的回调函数，无返回值。
   */
  forAttempt() {
    let isFirstDelta = true;
    let pendingPrefix = "";
    return (event: unknown): void => {
      if (this.signal.aborted || this.blocked || this.length >= maxThinkingLength) return;
      const delta = extractThinkingDelta(this.protocol, event);
      if (!delta) return;

      const previousText = this.lastSection?.kind === delta.kind ? this.lastSection.text : "";
      if ((isFirstDelta || previousText === "") && pendingPrefix === "" && delta.text.trim() === "") return;

      // 重试可能以不同分块重放上一段内容，只暂存匹配前缀，内容分叉后再决定发送或丢弃。
      if (isFirstDelta && previousText !== "") {
        pendingPrefix += delta.text;
        if (previousText.startsWith(pendingPrefix)) return;
        if (pendingPrefix.startsWith(previousText)) {
          delta.text = pendingPrefix.slice(previousText.length);
          isFirstDelta = false;
        } else {
          delta.text = pendingPrefix;
        }
        pendingPrefix = "";
      }

      const sample = this.tail + delta.text;
      if (containsSensitiveContent(sample)) {
        this.clear();
        this.blocked = true;
        return;
      }
      this.tail = sample.slice(-32);

      let separator = "";
      if (isFirstDelta || this.lastSection?.kind !== delta.kind) {
        if (this.length > 0) separator = "\n\n";
        if (this.length + separator.length >= maxThinkingLength) return;
        this.lastSection = { kind: delta.kind, text: "" };
      }

      const allowedLength = maxThinkingLength - this.length - separator.length;
      const text = delta.text.slice(0, allowedLength);
      this.lastSection.text += text;
      delta.text = separator + text;
      this.length += delta.text.length;
      isFirstDelta = false;
      this.emit(delta);
    };
  }

  clear(): void {
    if (this.length > 0 && !this.signal.aborted) this.emit({ type: "thinking_reset" });
    this.lastSection = undefined;
    this.length = 0;
    this.tail = "";
  }
}
