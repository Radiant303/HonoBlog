import { randomBytes } from "node:crypto";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import type { AssistantMessage, ToolCall, TranscriptContext } from "@earendil-works/pi-ai";
import { AssistantMessageEventStream } from "@earendil-works/pi-ai/utils/event-stream";
import { createApp } from "../src/app";
import type { ChatEvent, ChatInput } from "../src/common/chat";
import type { InferenceConfig } from "../src/common/models";
import { AuthRepository } from "../src/database/auth";
import { ChatRepository } from "../src/database/chat";
import { HealthService } from "../src/services";
import { AuthService } from "../src/services/auth";
import { ChatService } from "../src/services/agents/chat";
import type { Result } from "../src/services/agents/results";
import { ModelConfigService } from "../src/services/models";
import { createTestContext } from "./helpers";

export const question = "video 标签的文章说 Bilibili 的 id 填什么？";
export const quote = "嵌入 Bilibili 时，id 填 bvid。";
export const searchArgs = { query: "Bilibili", scope: "content", tag: "video" };
export const ask = (content: string, pageSlug?: string): ChatInput => ({ messages: [{ role: "user", content }], pageSlug });
export const call = (name: string, args: ToolCall["arguments"] = {}): ToolCall =>
  ({ type: "toolCall", id: crypto.randomUUID(), name, arguments: args });
export const fakeConfig: InferenceConfig = { modelId: "fixture", protocol: "openai", reasoning: "auto", contextLength: 32768,
  maxOutputTokens: 32_768, baseUrl: "https://example.invalid/v1", apiKey: "test-credential-only" };
export type UsageRow = { request_id: string; model_id: string; model_calls: number; tool_calls: number;
  visitor_key: string | null; user_id: number | null; created_at: string;
  tools_json: string; usage_json: string; status: string; error_code: string | null };

export async function fixture(stream?: StreamFn, config: InferenceConfig | null = fakeConfig, timeoutMs?: number) {
  const ctx = await createTestContext(true, true);
  const admin = new AuthRepository(ctx.database).createUser({ githubUserId: "10", login: "test", displayName: "test",
    avatarUrl: null, profileUrl: null }, "admin", new Date().toISOString());
  const encryptionKey = randomBytes(32).toString("hex");
  const models = new ModelConfigService(ctx.database, { encryptionKey });
  if (config) models.save(config, admin);
  const usage = new ChatRepository(ctx.database);
  const authService = new AuthService(ctx.database, { env: { SESSION_SECRET: "x".repeat(40) }, cookieSecure: false });
  const app = createApp({ healthService: new HealthService(ctx.database), postQueryService: ctx.query,
    authService,
    chatService: new ChatService({ posts: ctx.tools, reference: slug => ctx.repository.publicReference(slug),
      loadModel: () => new ModelConfigService(ctx.database, { encryptionKey }).forInference(),
      usage, stream, timeoutMs }) });
  const request = (body: unknown, signal?: AbortSignal, headers: Record<string, string> = {}) => app.request("/api/chat", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal });
  const log = (id: string) => ctx.database.query<UsageRow>("SELECT * FROM chat_usage WHERE request_id = ?").get(id);
  const chat = async (body: ChatInput) => {
    const res = await request(body);
    const raw = await res.text();
    const events = raw.trim().split("\n").map(line => JSON.parse(line) as ChatEvent);
    const text = events.reduce((body, e) => e.type === "text_reset" ? "" : e.type === "text" ? body + e.text : body, "");
    return { res, raw, events, text: text || undefined,
      links: events.find(e => e.type === "done")?.links, log: log(res.headers.get("x-request-id")!)! };
  };
  return { ...ctx, app, models, request, chat, log, authService, admin };
}

export function scripted(step: (results: Result[], index: number, context: TranscriptContext) => unknown, noUsage = false) {
  const requests: TranscriptContext[] = [];
  const signals: AbortSignal[] = [];
  const results: Result[][] = [];
  const stream: StreamFn = async (model, context, options) => {
    const index = requests.length;
    requests.push(structuredClone(context));
    signals.push(options!.signal!);
    const seen = context.messages.flatMap(m => m.role === "toolResult" && !m.isError && m.content[0]?.type === "text"
      ? [JSON.parse(m.content[0].text) as Result] : []);
    results.push(seen);
    const reply = await step(seen, index, context);
    const tools = Array.isArray(reply) ? reply : (reply as ToolCall)?.type === "toolCall" ? [reply as ToolCall] : null;
    const message: AssistantMessage = {
      role: "assistant", model: model.id, api: model.api, provider: model.provider, timestamp: Date.now(),
      stopReason: tools ? "toolUse" : "stop", content: tools ?? [{ type: "text", text: typeof reply === "string" ? reply : JSON.stringify(reply) }],
      usage: { input: noUsage ? 0 : 20, output: noUsage ? 0 : 12, totalTokens: noUsage ? 0 : 32,
        cacheRead: 0, cacheWrite: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    };
    const out = new AssistantMessageEventStream();
    out.push({ type: "done", reason: tools ? "toolUse" : "stop", message });
    out.end(message);
    return out;
  };
  return { stream, requests, signals, results };
}

export function readHit(result: Result) {
  if (!("items" in result)) throw new Error("Expected search hits");
  const hit = result.items[0]!;
  if (!("version" in hit && "matchOffset" in hit && typeof hit.matchOffset === "number")) throw new Error("Missing offset");
  return call("read_post", { slug: hit.slug, version: hit.version, offset: Math.max(0, hit.matchOffset - 300) });
}
