import { runAgentLoop, type StreamFn } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, Message } from "@earendil-works/pi-ai";
import { ChatError, type ChatEvent, type ChatInput, type ChatMetrics, type VerifiedReply } from "../../common/chat";
import type { InferenceConfig } from "../../common/models";
import { PromptBudget, systemPrompt, userMessage } from "./context";
import type { PostTools } from "./posts";
import { resolveModel, streamPi } from "./provider";
import { RoundResults, type Reference } from "./results";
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

function recordUsage(metrics: ChatMetrics, message: AssistantMessage) {
  const call = metrics.models.at(-1)!;
  const usage = message.usage;
  call.elapsedMs = message.durationMs ?? Math.max(0, Date.now() - message.timestamp);
  if (!usage) return;
  const input = usage.input + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
  if (Number.isSafeInteger(input) && input > 0 && Number.isSafeInteger(usage.output) && usage.output >= 0) {
    Object.assign(call, { input, output: usage.output, source: "provider" });
  }
}

function modelFailure(message: AssistantMessage): ChatError {
  const error = message.errorMessage ?? "";
  if (/(?:tools?|function.call).*(?:unsupported|not supported|not available|不支持)|(?:不支持|unsupported|does not support).*?(?:tools?|function.call)/i.test(error)) {
    return new ChatError("TOOLS_UNSUPPORTED");
  }
  if (/context.length|maximum context|too many tokens/i.test(error)) return new ChatError("BUDGET_EXCEEDED");
  return new ChatError("MODEL_UNAVAILABLE");
}

export function prepareAgent(options: RunOptions) {
  const { config, input, signal, metrics, posts, reference, emit } = options;
  const { model, level } = resolveModel(config);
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
            if (metrics.models.length >= 8) throw new ChatError("BUDGET_EXCEEDED");
            budget.fit(context.messages, round);
          },
        }, event => {
          check();
          if (event.type === "message_end" && event.message.role === "assistant") {
            recordUsage(metrics, event.message);
            if (event.message.stopReason === "length") throw new ChatError("BUDGET_EXCEEDED");
            if (["aborted", "error", "pending", "deferred"].includes(event.message.stopReason)) throw modelFailure(event.message);
          }
          round.onEvent(event);
        }, signal, (model, context, opts) => {
          check();
          metrics.models.push({ elapsedMs: 0, input: null, output: null, source: "unavailable" });
          return (options.stream ?? streamPi)(model, context, opts);
        });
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
          refreshed = true;
          previous = [];
          state = start(true);
        } else if (error.code === "UNVERIFIED_ANSWER" && !corrected) {
          corrected = true;
          state.prompts = [userMessage("上次答复未通过校验。请补读缺少的原文，核对本轮 resultId 和逐字引文，仅返回约定 JSON。缺证时返回 insufficient。")];
        } else throw error;
      }
    }
  };
}
