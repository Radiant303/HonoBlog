import type { StreamFn } from "@earendil-works/pi-agent-core";
import { streamPi } from "../src/services/agents/provider";
import type { Result } from "../src/services/agents/results";
import { ask, fixture, question } from "./chat-fixtures";

const apiKey = process.env.DEEPSEEK_API_KEY;
if (!apiKey) throw new Error("请通过进程环境变量 DEEPSEEK_API_KEY 注入本次测试凭据。");
const insufficient = process.argv.includes("--insufficient");
const liveQuestion = insufficient ? "video 标签里视频的默认分辨率是多少？" : question;
const chat = process.argv.includes("--chat-completions");
const endpoint = `https://api.deepseek.com/${chat ? "chat/completions" : "responses"}`;
const statuses: number[] = [];
const transport = (async (input: string | Request | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : input.toString();
  if (url !== endpoint || init?.method?.toUpperCase() !== "POST") throw new Error("Unexpected test endpoint");
  const response = await fetch(input, init);
  statuses.push(response.status);
  return response;
}) as typeof fetch;

let version: number | undefined, hit: number | undefined, readOffset: number | undefined;
let hasQuote = false;
const observe: StreamFn = (model, context, options) => {
  const calls = context.messages.flatMap(m => m.role === "assistant" ? m.content.filter(c => c.type === "toolCall") : []);
  for (const msg of context.messages) {
    if (msg.role !== "toolResult" || msg.isError || msg.content[0]?.type !== "text") continue;
    const args = calls.find(c => c.id === msg.toolCallId)?.arguments;
    const result = JSON.parse(msg.content[0].text) as Result;
    if (msg.toolName === "search_posts" && "items" in result && args?.tag === "video" && args.scope === "content") {
      const item = result.items.find(post => post.slug === "video-note");
      if (item && "version" in item && "matchOffset" in item && typeof item.matchOffset === "number") {
        hit = item.matchOffset;
        version = item.version;
      }
    }
    if (msg.toolName === "read_post" && "text" in result && result.slug === "video-note" &&
        result.version === version && result.nextOffset === null && result.text.includes("id 填 bvid")) {
      readOffset = result.offset;
      hasQuote = true;
    }
  }
  return streamPi(model, context, { ...options, fetch: transport });
};
const site = await fixture(observe, { protocol: chat ? "openai" : "openai-responses",
  baseUrl: chat ? "https://api.deepseek.com" : endpoint, modelId: "deepseek-flash",
  reasoning: "auto", contextLength: 131_072, apiKey });
try {
  const r = await site.chat(ask(liveQuestion));
  const cited = r.items?.find(item => item.url === "/posts/video-note");
  const located = Boolean(cited?.quote && cited.quote.includes("bvid") &&
    site.query.readPostText("video-note", version).contentText.includes(cited.quote));
  const ok = insufficient
    ? r.log?.status === "insufficient" && r.log?.error_code === null && r.items?.length === 0 &&
      (r.log?.tool_calls ?? 0) >= 1 && !r.raw.includes("1920") && !r.raw.includes("1080")
    : r.log?.status === "answer" && r.text?.includes("bvid") && hit !== undefined && hit > 5000 &&
      readOffset !== undefined && readOffset > 4500 && hasQuote && located;
  console.log(JSON.stringify({ endpoint, mode: insufficient ? "insufficient" : "answer", statuses, ok: Boolean(ok), hit, readOffset, version, located,
    events: r.events, modelCalls: r.log?.model_calls, toolCalls: r.log?.tool_calls,
    usage: JSON.parse(r.log?.usage_json ?? "[]"), error: r.log?.error_code }, null, 2));
  if (!ok) process.exitCode = 1;
} finally { site.cleanup(); }
