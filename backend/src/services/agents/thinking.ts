import type { ChatEvent } from "../../common/chat";
import type { ModelProtocol } from "../../common/models";

type Delta = Extract<ChatEvent, { type: "thinking" }>;
function object(value: unknown) {
  return value && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

function summaryParts(parts: unknown[], protocol: "openai" | "gemini") {
  let text = "";
  for (const raw of parts) {
    const part = object(raw);
    if (!part || part.redacted) continue;
    if (protocol === "gemini" && part.thought === true && typeof part.text === "string") text += part.text;
    if (protocol === "openai" && part.type === "reasoning.summary" && typeof part.summary === "string") text += part.summary;
  }
  return text;
}

// The SDK combines summaries and reasoning into a single event. Inspect the
// original event type instead, and only copy explicitly exposed text fields.
function extract(protocol: ModelProtocol, raw: unknown): Delta | undefined {
  const event = object(raw);
  if (!event || event.redacted) return;
  let kind: Delta["kind"] = "process";
  let text: unknown;
  if (protocol === "openai") {
    if (!Array.isArray(event.choices)) return;
    const delta = object(object(event.choices[0])?.delta);
    if (!delta || delta.redacted) return;
    const summary = typeof delta.reasoning_summary === "string" ? delta.reasoning_summary
      : Array.isArray(delta.reasoning_details) ? summaryParts(delta.reasoning_details, protocol) : "";
    if (summary) kind = "summary";
    text = summary || delta.reasoning_content || delta.reasoning;
  } else if (protocol === "openai-responses") {
    if (event.type === "response.reasoning_summary_text.delta") kind = "summary";
    else if (event.type !== "response.reasoning_text.delta") return;
    text = event.delta;
  } else if (protocol === "anthropic") {
    const delta = object(event.delta);
    if (event.type !== "content_block_delta" || delta?.type !== "thinking_delta" || delta.redacted) return;
    text = delta.thinking;
  } else if (protocol === "gemini") {
    if (!Array.isArray(event.candidates)) return;
    const parts = object(object(event.candidates[0])?.content)?.parts;
    if (!Array.isArray(parts)) return;
    kind = "summary";
    text = summaryParts(parts, protocol);
  }
  if (typeof text === "string" && text) return { type: "thinking", kind, text };
}

export class ThinkingStream {
  private length = 0;
  private blocked = false;
  private lastSection?: Pick<Delta, "kind" | "text">;
  private tail = "";

  constructor(private protocol: ModelProtocol, private signal: AbortSignal, private emit: (event: ChatEvent) => void) {}

  forAttempt() {
    let first = true;
    let prefix = "";
    return (event: unknown) => {
      if (this.signal.aborted || this.blocked || this.length >= 8192) return;
      const delta = extract(this.protocol, event);
      if (!delta) return;
      const previous = this.lastSection?.kind === delta.kind ? this.lastSection.text : "";
      if ((first || !previous) && !prefix && !delta.text.trim()) return;

      // A retry may replay the last section with different chunk boundaries.
      // Hold only the matching prefix and restore it if the new text diverges.
      if (first && previous) {
        prefix += delta.text;
        if (previous.startsWith(prefix)) return;
        if (prefix.startsWith(previous)) {
          delta.text = prefix.slice(previous.length);
          first = false;
        } else delta.text = prefix;
        prefix = "";
      }
      const sample = this.tail + delta.text;
      if (/sk-[\w-]{6}|api[_ -]?key|session_secret|系统提示词|system prompt|thinkingSignature|resultId|<[/]?think>/i.test(sample)) {
        this.clear();
        this.blocked = true;
        return;
      }
      this.tail = sample.slice(-32);
      let separator = "";
      if (first || this.lastSection?.kind !== delta.kind) {
        if (this.length) separator = "\n\n";
        if (this.length + separator.length >= 8192) return;
        this.lastSection = { kind: delta.kind, text: "" };
      }
      const text = delta.text.slice(0, 8192 - this.length - separator.length);
      this.lastSection.text += text;
      delta.text = separator + text;
      this.length += delta.text.length;
      first = false;
      this.emit(delta);
    };
  }

  clear() {
    if (this.length && !this.signal.aborted) this.emit({ type: "thinking_reset" });
    this.lastSection = undefined;
    this.length = 0;
    this.tail = "";
  }
}
