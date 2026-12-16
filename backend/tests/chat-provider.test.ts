import { expect, test } from "bun:test";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import { resolveModel, streamPi } from "../src/services/agents/provider";
import { ask, call, fakeConfig, fixture, question, scripted } from "./chat-fixtures";

const adapters = [
  ["openai", "/v1", "/v1/chat/completions"],
  ["openai-responses", "/v1/responses", "/v1/responses"],
  ["anthropic", "/v1", "/v1/messages"],
  ["gemini", "/v1beta", "/v1beta/models/fixture:streamGenerateContent"],
] as const;
for (const [protocol, base, path] of adapters) {
  test(`Pi ${protocol} uses stored credentials, correct protocol, five tools and no retry on 400`, async () => {
    const sent: { url: URL; init: RequestInit }[] = [];
    const transport = (async (url: string, init: RequestInit) => {
      sent.push({ url: new URL(url), init });
      return Response.json({ error: { message: "tools not supported" } }, { status: 400 });
    }) as unknown as typeof fetch;
    const stream: StreamFn = (model, context, opts) => streamPi(model, context, { ...opts, fetch: transport });
    const maxOutputTokens = protocol === "openai" ? 32_768 : 20_000;
    const s = await fixture(stream, { ...fakeConfig, protocol, baseUrl: `https://example.invalid${base}`,
      contextLength: 65_536, maxOutputTokens });
    try {
      const r = await s.chat(ask(question));
      expect(sent).toHaveLength(1);
      const { url, init } = sent[0]!;
      expect(url.pathname).toBe(path);
      expect(url.href).not.toContain(fakeConfig.apiKey);
      expect(init.redirect).toBe("error");
      const headers = new Headers(init.headers);
      expect(headers.get("cookie")).toBeNull();
      expect(headers.get(protocol === "anthropic" ? "x-api-key" : protocol === "gemini" ? "x-goog-api-key" : "authorization"))
        .toContain(fakeConfig.apiKey);
      const body = JSON.parse(String(init.body));
      expect(body.max_completion_tokens ?? body.max_tokens ?? body.max_output_tokens ?? body.generationConfig?.maxOutputTokens)
        .toBe(maxOutputTokens);
      expect(protocol === "gemini" ? body.tools[0].functionDeclarations : body.tools).toHaveLength(5);
      expect(String(init.body)).not.toContain(fakeConfig.apiKey);
      expect(r.log).toMatchObject({ error_code: "TOOLS_UNSUPPORTED", model_calls: 1, tool_calls: 0 });
      expect(r.events.map(e => e.type)).toEqual(["error"]);
    } finally { s.cleanup(); }
  }, 15000);
}

test("retries only the failed provider call silently for every transient HTTP status", async () => {
  const statuses = [408, 409, 429, 500, 502, 503, 504];
  let attempts = 0;
  const stream: StreamFn = (model, context, opts) => {
    const index = attempts++;
    if (index % 2) return success.stream(model, context, opts);
    const fetch = (async () => Response.json({ error: { message: "do not show this" } },
      { status: statuses[index / 2] })) as unknown as typeof globalThis.fetch;
    return streamPi(model, context, { ...opts, fetch });
  };
  const success = scripted(() => "你好呀。");
  const s = await fixture(stream);
  try {
    for (const status of statuses) {
      const r = await s.chat(ask(String(status)));
      expect(r.log).toMatchObject({ model_calls: 2, status: "conversation", error_code: null });
      expect(r.events.map(e => e.type)).toEqual(["text", "done"]);
      expect(r.raw).not.toContain("do not show this");
    }
    expect(attempts).toBe(14);
  } finally { s.cleanup(); }
}, 15000);

test("timeouts and connection failures after a read do not repeat the tool or lose evidence", async () => {
  const script = scripted(([read], i) => {
    if (!read) return call("read_post", { slug: "video-note", offset: 5000 });
    if (i === 1) throw new DOMException("expired", "TimeoutError");
    if (i === 2) throw Object.assign(new Error("offline"), { name: "ConnectionError" });
    if (i === 3) throw Object.assign(new Error("network"), { code: "ECONNRESET" });
    return "id 填 bvid。";
  });
  const s = await fixture(script.stream);
  try {
    const r = await s.chat(ask(question));
    expect(r.events.map(e => e.type)).toEqual(["tool", "text", "done"]);
    expect(r.log).toMatchObject({ model_calls: 5, tool_calls: 1, status: "answer" });
    expect(new Set(script.results.slice(1).map(result => result[0]?.resultId)).size).toBe(1);
    expect(r.text).toContain("bvid");
  } finally { s.cleanup(); }
}, 10000);

test("persistent 503 stops after three retries, emitting just one sanitized failure", async () => {
  let attempts = 0;
  const fetch = (async () => {
    attempts++;
    return Response.json({ error: { message: "upstream detail" } }, { status: 503 });
  }) as unknown as typeof globalThis.fetch;
  const s = await fixture((model, context, opts) => streamPi(model, context, { ...opts, fetch }));
  try {
    const r = await s.chat(ask("嗨"));
    expect(attempts).toBe(4);
    expect(r.events).toEqual([{ type: "error", code: "MODEL_UNAVAILABLE", retryable: true, message: expect.any(String) }]);
    expect(r.log.model_calls).toBe(4);
    expect(r.raw).not.toContain("upstream detail");
  } finally { s.cleanup(); }
}, 10000);

test("cancelling during backoff prevents the next attempt", async () => {
  const started = Promise.withResolvers<void>();
  const script = scripted(() => {
    started.resolve();
    throw new Error("Timeout");
  });
  const s = await fixture(script.stream);
  try {
    const response = await s.request(ask(question));
    await started.promise;
    await Bun.sleep(30);
    await response.body!.cancel();
    await Bun.sleep(300);
    expect(script.requests).toHaveLength(1);
    expect(s.log(response.headers.get("x-request-id")!)).toMatchObject({ status: "cancelled", model_calls: 1 });
  } finally { s.cleanup(); }
});

test("does not retry earlier than Retry-After when it exceeds the round deadline", async () => {
  const fetch = (async () => Response.json({ error: { message: "slow down" } },
    { status: 429, headers: { "Retry-After": "120" } })) as unknown as typeof globalThis.fetch;
  const s = await fixture((model, context, opts) => streamPi(model, context, { ...opts, fetch }));
  try {
    const r = await s.chat(ask("你好"));
    expect(r.log).toMatchObject({ model_calls: 1, error_code: "MODEL_UNAVAILABLE" });
    expect(r.events).toHaveLength(1);
  } finally { s.cleanup(); }
});

test("provider context overflow gives a new-chat prompt", async () => {
  const transport = (async () => Response.json({ error: {
    code: "context_length_exceeded", message: "This model's maximum context length is 131072 tokens.",
  } }, { status: 400 })) as unknown as typeof fetch;
  const stream: StreamFn = (model, context, opts) => streamPi(model, context, { ...opts, fetch: transport });
  const s = await fixture(stream);
  try {
    const r = await s.chat(ask("你好"));
    expect(r.events).toEqual([{ type: "error", code: "CONTEXT_EXCEEDED", retryable: false,
      message: expect.stringContaining("请新开会话") }]);
    expect(r.log).toMatchObject({ error_code: "CONTEXT_EXCEEDED", model_calls: 1 });
  } finally { s.cleanup(); }
});

test("a small context window leaves room for input and adapts output after each tool result", async () => {
  const limits: number[] = [];
  const script = scripted(([result]) => result ? "已阅读。" : call("read_post", { slug: "video-note" }));
  const s = await fixture((model, context, opts) => {
    limits.push(model.maxTokens);
    return script.stream(model, context, opts);
  });
  try {
    const r = await s.chat(ask(question));
    expect(r.text).toBe("已阅读。");
    expect(limits).toHaveLength(2);
    expect(limits[0]!).toBeLessThan(fakeConfig.contextLength);
    expect(limits[1]!).toBeLessThan(limits[0]!);
    expect(limits[1]!).toBeGreaterThan(0);
  } finally { s.cleanup(); }
});

test("known context limit, output limit and reasoning capability cap saved settings", () => {
  expect(resolveModel({ ...fakeConfig, modelId: "gpt-4o" }).model.maxTokens).toBe(16_384);
  const config = { ...fakeConfig, baseUrl: "https://api.deepseek.com", modelId: "deepseek-flash", contextLength: 2_000_000 };
  expect(resolveModel({ ...config, maxOutputTokens: 65_536 }).model.maxTokens).toBe(65_536);
  expect(resolveModel(config).model.contextWindow).toBe(1_000_000);
  expect(resolveModel({ ...config, reasoning: "low" }).level).toBe("low");
  expect(resolveModel({ ...config, reasoning: "medium" }).level).toBeUndefined();
  expect(resolveModel({ ...config, modelId: "unknown", reasoning: "high" }).level).toBeUndefined();
});
