import { ChatError, type ChatEvent } from "../../common/chat";

// Some compatible providers put private blocks in the ordinary text channel.
// A tag, a credential or a UTF-16 pair can span multiple provider events.
function visibleText(raw: string, apiKey: string, final: boolean) {
  let text = raw.replace(/<think\b[^>]*(?:>[\s\S]*?(?:<\/think\s*>|$)|$)/gi, "").trim();
  if (/<\/?think\b/i.test(text) || (apiKey && text.includes(apiKey))) return "";
  if (final) return text;
  const start = text.lastIndexOf("<");
  if (start >= 0) {
    const tail = text.slice(start).toLowerCase();
    if ("<think".startsWith(tail) || "</think".startsWith(tail)) text = text.slice(0, start);
  }
  if (apiKey) {
    for (let i = Math.max(0, text.length - apiKey.length + 1); i < text.length; i++) {
      if (apiKey.startsWith(text.slice(i))) {
        text = text.slice(0, i);
        break;
      }
    }
  }
  return text.replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}

export class AnswerStream {
  private raw = "";
  private sent = "";
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private apiKey: string, private signal: AbortSignal,
    private emit: (event: ChatEvent) => void, private checkSources: () => void) {}

  append(delta: string) {
    this.raw += delta;
    if (this.timer || this.signal.aborted) return;
    // Coalesce bursts so Markdown rendering and source checks run at most 25 times/s.
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.signal.aborted) return;
      const next = visibleText(this.raw, this.apiKey, false);
      if (!next || next === this.sent) return;
      try { this.checkSources(); }
      catch {
        // The final source check handles a changed article by restarting the round.
        this.retract();
        return;
      }
      this.publish(next);
    }, 40);
  }

  private publish(text: string) {
    if (!text.startsWith(this.sent)) this.retract();
    const delta = text.slice(this.sent.length);
    if (delta) this.emit({ type: "text", text: delta });
    this.sent = text;
  }

  retract() {
    if (this.sent && !this.signal.aborted) this.emit({ type: "text_reset" });
    this.sent = "";
  }

  reset() {
    this.stop();
    this.retract();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.raw = "";
  }

  finish(raw: string) {
    const text = visibleText(raw, this.apiKey, true);
    if (!text) throw new ChatError("MODEL_UNAVAILABLE");
    this.checkSources();
    this.publish(text);
    return text;
  }
}
