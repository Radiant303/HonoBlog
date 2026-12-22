import { ChatError, type ChatEvent } from "../../common/chat";

/**
 * 从普通文本通道中提取可公开内容。
 * 部分兼容供应商会把私有块放进正文通道，标签、密钥或 UTF-16 代理项还可能横跨多个增量事件。
 */
function extractVisibleText(rawText: string, apiKey: string, isFinal: boolean): string {
  let text = rawText.replace(/<think\b[^>]*(?:>[\s\S]*?(?:<\/think\s*>|$)|$)/gi, "").trim();
  if (/<\/?think\b/i.test(text) || (apiKey !== "" && text.includes(apiKey))) return "";
  if (isFinal) return text;

  const tagStart = text.lastIndexOf("<");
  if (tagStart >= 0) {
    const tail = text.slice(tagStart).toLowerCase();
    if ("<think".startsWith(tail) || "</think".startsWith(tail)) text = text.slice(0, tagStart);
  }

  if (apiKey !== "") {
    const firstCandidate = Math.max(0, text.length - apiKey.length + 1);
    for (let index = firstCandidate; index < text.length; index++) {
      if (apiKey.startsWith(text.slice(index))) {
        text = text.slice(0, index);
        break;
      }
    }
  }
  return text.replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}

/**
 * 合并模型增量正文并控制推送频率，必要时撤回已发送前缀。
 */
export class AnswerStream {
  private rawText = "";
  private sentText = "";
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private apiKey: string,
    private signal: AbortSignal,
    private emit: (event: ChatEvent) => void,
    private checkSources: () => void,
  ) {}

  /**
   * 追加一段原始增量；已有定时器或请求已取消时不重复调度。
   * @param delta 模型返回的原始文本增量。
   */
  append(delta: string): void {
    this.rawText += delta;
    if (this.timer !== undefined || this.signal.aborted) return;

    // 合并高频增量，使 Markdown 渲染和来源检查每秒最多执行 25 次。
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.signal.aborted) return;
      const nextText = extractVisibleText(this.rawText, this.apiKey, false);
      if (nextText === "" || nextText === this.sentText) return;
      try {
        this.checkSources();
      } catch {
        // 来源已变化时先撤回正文，轮次结束前的最终校验会决定重试或失败。
        this.retract();
        return;
      }
      this.publish(nextText);
    }, 40);
  }

  private publish(text: string): void {
    if (!text.startsWith(this.sentText)) this.retract();
    const delta = text.slice(this.sentText.length);
    if (delta !== "") this.emit({ type: "text", text: delta });
    this.sentText = text;
  }

  retract(): void {
    if (this.sentText !== "" && !this.signal.aborted) this.emit({ type: "text_reset" });
    this.sentText = "";
  }

  reset(): void {
    this.stop();
    this.retract();
  }

  stop(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.rawText = "";
  }

  /**
   * 校验并发布最终完整回答。
   * @param rawText 模型最终返回的原始正文。
   * @returns 清洗后的最终回答文本。
   * @throws {ChatError} 清洗后正文为空时抛出 MODEL_UNAVAILABLE，来源失效时由来源检查抛出对应异常。
   */
  finish(rawText: string): string {
    const text = extractVisibleText(rawText, this.apiKey, true);
    if (!text) throw new ChatError("MODEL_UNAVAILABLE");
    this.checkSources();
    this.publish(text);
    return text;
  }
}
