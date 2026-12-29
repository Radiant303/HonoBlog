import { runAgentLoop, type StreamFn } from "@earendil-works/pi-agent-core";
import { isContextOverflow, type Message } from "@earendil-works/pi-ai";
import { ChatError, type ChatEvent, type ChatInput, type ChatMetrics, type ChatReply } from "../../common/chat";
import type { InferenceConfig } from "../../common/models";
import { asciiLower, normalizeLineEndings } from "../../utils/text";
import { AnswerStream } from "./answer";
import { checkConversationLength, PromptBudget, systemPrompt } from "./context";
import type { PostTools } from "./posts";
import { resolveModel, streamPi } from "./provider";
import { RoundResults, type Reference } from "./results";
import { withModelRetries } from "./retry";
import { ThinkingStream } from "./thinking";

interface RunOptions {
  input: ChatInput;
  config: InferenceConfig;
  posts: PostTools;
  reference: Reference;
  signal: AbortSignal;
  deadline: number;
  metrics: ChatMetrics;
  emit: (event: ChatEvent) => void;
  stream?: StreamFn;
}

const beforeToolName = ["不支持", "unsupported", "does not support"];
const afterToolName = ["不支持", "unsupported", "not supported", "not available"];
const overflowMessages = ["超出", "超过", "超限", "已满"];

function mentionsTool(text: string): boolean {
  if (text.includes("tool")) return true;
  // 供应商使用 function_call、function.call 等写法，两个单词间隔一个字符。
  let index = text.indexOf("function");
  while (index >= 0) {
    if (text.startsWith("call", index + "function".length + 1)) return true;
    index = text.indexOf("function", index + "function".length);
  }
  return false;
}

function reportsUnsupportedTools(line: string): boolean {
  for (const phrase of beforeToolName) {
    const index = line.indexOf(phrase);
    if (index >= 0 && mentionsTool(line.slice(index + phrase.length))) return true;
  }
  for (const phrase of afterToolName) {
    const index = line.lastIndexOf(phrase);
    if (index >= 0 && mentionsTool(line.slice(0, index))) return true;
  }
  return false;
}

function reportsContextOverflow(line: string): boolean {
  const maxGap = 10;
  let index = line.indexOf("上下文");
  while (index >= 0) {
    let start = index + "上下文".length;
    if (line.startsWith("长度", start) || line.startsWith("窗口", start)) start += 2;
    for (const message of overflowMessages) {
      if (line.slice(start, start + maxGap + message.length).includes(message)) return true;
    }
    index = line.indexOf("上下文", start);
  }
  return false;
}

export function modelFailure(error: string): ChatError {
  const lines = normalizeLineEndings(asciiLower(error)).replaceAll("\u2028", "\n").replaceAll("\u2029", "\n").split("\n");
  if (lines.some(reportsUnsupportedTools)) return new ChatError("TOOLS_UNSUPPORTED");
  if (lines.some(reportsContextOverflow)) return new ChatError("CONTEXT_EXCEEDED");
  return new ChatError("MODEL_UNAVAILABLE");
}

export function prepareAgent(options: RunOptions) {
  const { config, input, signal, metrics, posts, reference, emit } = options;
  const { model, level } = resolveModel(config);
  checkConversationLength(input, model.contextWindow);
  const check = () => {
    signal.throwIfAborted();
    if (Date.now() >= options.deadline) throw new ChatError("TIMEOUT");
  };
  function start(refresh: boolean) {
    const page = input.pageSlug && reference(input.pageSlug) ? input.pageSlug : undefined;
    const budget = new PromptBudget(input, page, model);
    const round = new RoundResults(posts, reference, signal, metrics, emit);
    const system = systemPrompt + (refresh ? "\n文章版本或公开状态已变化。请从头重新定位、取证。" : "");
    const prompts: Message[] = [{ role: "system", content: system, timestamp: Date.now() }, budget.prompt()];
    budget.fit([{ ...prompts[0]!, role: "system", content: system, toolsAdded: round.tools }, prompts[1]!], round);
    return { budget, round, prompts };
  }
  const initial = start(false);
  return async (): Promise<ChatReply> => {
    for (let attempt = 0; ; attempt++) {
      check();
      const { budget, round, prompts } = attempt ? start(true) : initial;
      const answer = new AnswerStream(config.apiKey, signal, emit, () => round.checkSources());
      const thinking = new ThinkingStream(config.protocol, signal, event => {
        answer.retract();
        emit(event);
      });
      const stream = withModelRetries(options.stream ?? streamPi, metrics, signal, options.deadline, thinking, answer);
      try {
        const messages = await runAgentLoop(prompts, { messages: [], tools: round.tools }, {
          model, apiKey: config.apiKey, reasoning: level, maxRetries: 0,
          toolExecution: "sequential", convertToLlm: messages => messages,
          prepareRequest: ({ context }) => {
            check();
            const maxTokens = budget.fit(context.messages, round);
            return { model: { ...model, maxTokens } };
          },
        }, event => {
          check();
          if (event.type === "message_end" && event.message.role === "assistant") {
            if (isContextOverflow(event.message, model.contextWindow)) throw new ChatError("CONTEXT_EXCEEDED");
            if (event.message.stopReason === "length") throw new ChatError("BUDGET_EXCEEDED");
            if (["aborted", "error", "pending", "deferred"].includes(event.message.stopReason)) {
              throw modelFailure(String(event.message.errorMessage ?? ""));
            }
          }
          round.onEvent(event);
        }, signal, stream);
        check();
        const last = messages.at(-1);
        if (last?.role !== "assistant") throw new ChatError("MODEL_UNAVAILABLE");
        const text = answer.finish(last.content.map(part => part.type === "text" ? part.text : "").join(""));
        return { links: round.links(text), status: metrics.tools.length ? "answer" : "conversation" };
      } catch (error) {
        check();
        if (!(error instanceof ChatError)) throw new ChatError("MODEL_UNAVAILABLE");
        if (error.code !== "STALE_VERSION" || attempt) throw error;
        answer.reset();
        thinking.clear();
      }
    }
  };
}
