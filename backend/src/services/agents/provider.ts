import { hasApi, getSupportedThinkingLevels, type Api, type Model, type SimpleStreamOptions } from "@earendil-works/pi-ai";
import { OPENAI_MODELS } from "@earendil-works/pi-ai/providers/openai.models";
import { DEEPSEEK_MODELS } from "@earendil-works/pi-ai/providers/deepseek.models";
import { GOOGLE_MODELS } from "@earendil-works/pi-ai/providers/google.models";
import { ANTHROPIC_MODELS } from "@earendil-works/pi-ai/providers/anthropic.models";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { InferenceConfig } from "../../common/models";
import { ChatError } from "../../common/chat";
import { asciiLower, removeSuffix } from "../../utils/text";

const nonChatModelPrefixes = [
  "text-embedding", "embedding-", "embed-", "whisper-", "tts-", "dall-e-", "gpt-image-", "omni-moderation",
];

const adapters = {
  openai: ["openai-completions", "openai", OPENAI_MODELS],
  "openai-responses": ["openai-responses", "openai", OPENAI_MODELS],
  anthropic: ["anthropic-messages", "anthropic", ANTHROPIC_MODELS],
  gemini: ["google-generative-ai", "google", GOOGLE_MODELS],
} as const;

export function resolveModel(config: InferenceConfig) {
  const { protocol, modelId: id, reasoning } = config;
  const [api, vendor, catalog] = adapters[protocol];
  const deepseek = new URL(config.baseUrl).hostname === "api.deepseek.com";
  const candidates: Record<string, Model<Api>> = deepseek ? DEEPSEEK_MODELS : catalog;
  const known = Object.hasOwn(candidates, id) ? candidates[id] : undefined;
  const modelName = asciiLower(id);
  if (nonChatModelPrefixes.some(prefix => modelName.startsWith(prefix))) {
    throw new ChatError("TOOLS_UNSUPPORTED");
  }
  let baseUrl = config.baseUrl;
  if (protocol === "anthropic") baseUrl = removeSuffix(baseUrl, "/v1");
  if (protocol === "openai-responses") baseUrl = removeSuffix(baseUrl, "/responses");
  if (protocol === "openai") baseUrl = removeSuffix(baseUrl, "/chat/completions");
  const contextWindow = Math.min(config.contextLength, known?.contextWindow ?? Infinity);
  const model: Model<Api> = {
    api, id, baseUrl, provider: deepseek ? "deepseek" : vendor, name: id, input: ["text"],
    contextWindow, maxTokens: Math.min(config.maxOutputTokens, known?.maxTokens ?? Infinity, contextWindow),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    reasoning: known?.reasoning ?? false, thinkingLevelMap: known?.thinkingLevelMap,
    compat: known?.api === api ? known.compat : undefined,
  };
  const level = reasoning !== "auto" && model.reasoning && getSupportedThinkingLevels(model).includes(reasoning)
    ? reasoning : undefined;
  return { model, level };
}

// SDK 辅助函数可能把省略的思考等级转换为显式的 `off`。
function keepProviderDefault(payload: unknown) {
  const body = payload as Record<string, unknown>;
  for (const field of ["reasoning", "reasoning_effort", "thinking", "enable_thinking"]) delete body[field];
  if (body.config) delete (body.config as Record<string, unknown>).thinkingConfig;
  return body;
}

export const streamPi: StreamFn = async (model, context, options) => {
  const origin = new URL(model.baseUrl).origin;
  const send = options?.fetch ?? globalThis.fetch;
  let sent = false;
  const safeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    options?.signal?.throwIfAborted();
    const url = new URL(input instanceof Request ? input.url : input);
    if (sent || url.origin !== origin || url.username || url.password) throw new ChatError("MODEL_UNAVAILABLE");
    sent = true;
    const response = await send(input, { ...init, redirect: "error", credentials: "omit", cache: "no-store" });
    await options?.onResponse?.({ status: response.status, headers: Object.fromEntries(response.headers) }, model);
    return response;
  }) as typeof fetch;
  const request: SimpleStreamOptions = {
    apiKey: options?.apiKey, signal: options?.signal, maxRetries: 0, cacheRetention: "none",
    fetch: safeFetch, maxTokens: model.maxTokens, reasoning: options?.reasoning,
    onProviderStreamEvent: options?.onProviderStreamEvent,
    onPayload: options?.reasoning ? undefined : keepProviderDefault,
  };
  if (hasApi(model, "openai-completions")) {
    return (await import("@earendil-works/pi-ai/api/openai-completions")).streamSimple(model, context, request);
  }
  if (hasApi(model, "openai-responses")) {
    return (await import("@earendil-works/pi-ai/api/openai-responses")).streamSimple(model, context, request);
  }
  if (hasApi(model, "anthropic-messages")) {
    return (await import("@earendil-works/pi-ai/api/anthropic-messages")).streamSimple(model, context, request);
  }
  if (hasApi(model, "google-generative-ai")) {
    return (await import("@earendil-works/pi-ai/api/google-generative-ai")).streamSimple(model, context, request);
  }
  throw new ChatError("TOOLS_UNSUPPORTED");
};
