import { expect, test } from "bun:test";
import type { StreamFn } from "@earendil-works/pi-agent-core";
import { resolveModel, streamPi } from "../src/services/agents/provider";
import { ask, fakeConfig, fixture, question } from "./chat-fixtures";

const adapters = [
  ["openai", "/v1", "/v1/chat/completions"],
  ["openai-responses", "/v1/responses", "/v1/responses"],
  ["anthropic", "/v1", "/v1/messages"],
  ["gemini", "/v1beta", "/v1beta/models/fixture:streamGenerateContent"],
] as const;
for (const [protocol, base, path] of adapters) {
  test(`Pi ${protocol} uses stored credentials, correct protocol, five tools and no transport retry`, async () => {
    const sent: { url: URL; init: RequestInit }[] = [];
    const transport = (async (url: string, init: RequestInit) => {
      sent.push({ url: new URL(url), init });
      return Response.json({ error: { message: "tools not supported" } }, { status: 400 });
    }) as unknown as typeof fetch;
    const stream: StreamFn = (model, context, opts) => streamPi(model, context, { ...opts, fetch: transport });
    const s = await fixture(stream, { ...fakeConfig, protocol, baseUrl: `https://example.invalid${base}` });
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
      expect(protocol === "gemini" ? body.tools[0].functionDeclarations : body.tools).toHaveLength(5);
      expect(String(init.body)).not.toContain(fakeConfig.apiKey);
      expect(r.log).toMatchObject({ error_code: "TOOLS_UNSUPPORTED", model_calls: 1, tool_calls: 0 });
      expect(r.events.map(e => e.type)).toEqual(["error"]);
    } finally { s.cleanup(); }
  }, 15000);
}

test("known context limit and reasoning capability cap saved settings", () => {
  const config = { ...fakeConfig, baseUrl: "https://api.deepseek.com", modelId: "deepseek-flash", contextLength: 2_000_000 };
  expect(resolveModel(config).model.contextWindow).toBe(1_000_000);
  expect(resolveModel({ ...config, reasoning: "low" }).level).toBe("low");
  expect(resolveModel({ ...config, reasoning: "medium" }).level).toBeUndefined();
  expect(resolveModel({ ...config, modelId: "unknown", reasoning: "high" }).level).toBeUndefined();
});
