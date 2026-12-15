import { runAgentLoop, type StreamFn } from "@earendil-works/pi-agent-core";
import { isContextOverflow, type AssistantMessage, type Message } from "@earendil-works/pi-ai";
import { ChatError, type ChatEvent, type ChatInput, type ChatMetrics, type ChatReply } from "../../common/chat";
import type { InferenceConfig } from "../../common/models";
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

function modelFailure(message: AssistantMessage): ChatError {
  const error = message.errorMessage ?? "";
  if (/(?:tools?|function.call).*(?:unsupported|not supported|not available|不支持)|(?:不支持|unsupported|does not support).*?(?:tools?|function.call)/i.test(error)) {
    return new ChatError("TOOLS_UNSUPPORTED");
  }
  if (/上下文(?:长度|窗口)?.{0,10}(?:超出|超过|超限|已满)/.test(error)) return new ChatError("CONTEXT_EXCEEDED");
  return new ChatError("MODEL_UNAVAILABLE");
}

export function prepareAgent(options: RunOptions) {
  const { config, input, signal, metrics, posts, reference, emit } = options;
  const { model, level } = resolveModel(config);
  checkConversationLength(input, model.contextWindow);
  const thinking = new ThinkingStream(config.protocol, signal, emit);
  const stream = withModelRetries(options.stream ?? streamPi, metrics, signal, options.deadline, thinking);
  const check = () => {
    signal.throwIfAborted();
    if (Date.now() >= options.deadline) throw new ChatError("TIMEOUT");
  };
  function start(refresh: boolean) {
    const page = input.pageSlug && reference(input.pageSlug) ? input.pageSlug : undefined;
    const budget = new PromptBudget(input, page, model.contextWindow - model.maxTokens);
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
      try {
        const messages = await runAgentLoop(prompts, { messages: [], tools: round.tools }, {
          model, apiKey: config.apiKey, reasoning: level, maxTokens: model.maxTokens, maxRetries: 0,
          toolExecution: "sequential", convertToLlm: messages => messages,
          prepareRequest: ({ context }) => {
            check();
            budget.fit(context.messages, round);
          },
        }, event => {
          check();
          if (event.type === "message_end" && event.message.role === "assistant") {
            if (isContextOverflow(event.message, model.contextWindow)) throw new ChatError("CONTEXT_EXCEEDED");
            if (event.message.stopReason === "length") throw new ChatError("BUDGET_EXCEEDED");
            if (["aborted", "error", "pending", "deferred"].includes(event.message.stopReason)) throw modelFailure(event.message);
          }
          round.onEvent(event);
        }, signal, stream);
        check();
        const last = messages.at(-1);
        if (last?.role !== "assistant") throw new ChatError("MODEL_UNAVAILABLE");
        // Only the final assistant message is an answer. Some compatible providers
        // embed reasoning in the text channel instead of sending separate events.
        const text = last.content.map(part => part.type === "text" ? part.text : "").join("")
          .replace(/<think\b[^>]*>[\s\S]*?(?:<\/think\s*>|$)/gi, "").trim();
        if (!text || /<\/?think\b/i.test(text) || (config.apiKey && text.includes(config.apiKey))) {
          throw new ChatError("MODEL_UNAVAILABLE");
        }
        return { text, links: round.finish(text), status: metrics.tools.length ? "answer" : "conversation" };
      } catch (error) {
        check();
        if (!(error instanceof ChatError)) throw new ChatError("MODEL_UNAVAILABLE");
        if (error.code !== "STALE_VERSION" || attempt) throw error;
        thinking.clear();
      }
    }
  };
}
