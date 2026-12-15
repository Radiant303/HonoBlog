import { runAgentLoop, type StreamFn } from "@earendil-works/pi-agent-core";
import { isContextOverflow, type AssistantMessage, type Message } from "@earendil-works/pi-ai";
import { ChatError, type ChatEvent, type ChatInput, type ChatMetrics, type VerifiedReply } from "../../common/chat";
import type { InferenceConfig } from "../../common/models";
import { checkConversationLength, PromptBudget, systemPrompt, userMessage } from "./context";
import type { PostTools } from "./posts";
import { resolveModel, streamPi } from "./provider";
import { RoundResults, type Reference } from "./results";
import { withModelRetries } from "./retry";
import { ThinkingStream } from "./thinking";
import { verifyReply } from "./verify";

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
  let state = start(false);
  let refreshed = false, corrected = false;
  return async (): Promise<VerifiedReply> => {
    let previous: Message[] = [];
    for (;;) {
      check();
      const { budget, round, prompts } = state;
      try {
        const messages = await runAgentLoop(prompts, { messages: previous, tools: round.tools }, {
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
        const text = last.content.map(part => part.type === "text" ? part.text : "").join("");
        previous.push(...messages);
        return verifyReply(text, round, budget.question);
      } catch (error) {
        check();
        if (!(error instanceof ChatError)) throw new ChatError("MODEL_UNAVAILABLE");
        if (error.code === "STALE_VERSION" && !refreshed) {
          thinking.clear();
          refreshed = true;
          previous = [];
          state = start(true);
        } else if ((error.code === "UNVERIFIED_ANSWER" || error.code === "INVALID_REPLY_FORMAT") && !corrected) {
          if (error.code === "UNVERIFIED_ANSWER") thinking.clear();
          corrected = true;
          state.prompts = [userMessage('只输出 JSON。闲聊用 {"type":"conversation","text":"简短回复"}。用过工具或涉及文章须核对本轮 resultId 和逐字引文，必要时补读，缺证用 insufficient。')];
        } else throw error;
      }
    }
  };
}
