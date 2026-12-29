import { afterEach, describe, expect, test } from "bun:test";
import { ModelConfigService } from "../src/services/models";
import { createTestContext, type TestContext } from "./helpers";
import { AuthRepository } from "../src/database/auth";

const contexts: TestContext[] = [];
afterEach(() => { while (contexts.length) contexts.pop()!.cleanup(); });
async function setup(request: typeof fetch, requestTimeoutMs?: number) {
  const context = await createTestContext(false); contexts.push(context);
  new AuthRepository(context.database).createUser({ githubUserId: "1", login: "admin", displayName: "admin", avatarUrl: null, profileUrl: null }, "admin", new Date().toISOString());
  const service = new ModelConfigService(context.database, { encryptionKey: "ab".repeat(32), fetch: request, requestTimeoutMs });
  return { context, service };
}
const response = (body: unknown, status = 200) => Response.json(body, { status });
const keyInput = { apiKey: "test-secret-key" };

describe("模型列表与加密配置", () => {
  test("OpenAI 两种协议使用 Bearer，分页 Anthropic，Gemini 去前缀与能力过滤", async () => {
    const seen: { url: string; headers: Headers }[] = [];
    const fetchMock = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString(), headers = new Headers(init?.headers);
      seen.push({ url, headers });
      if (url.includes("api.openai.com")) return response({ data: [{ id: " gpt-test " }, { id: "gpt-test" }, { id: "gpt-long", context_length: 65536 }] });
      if (url.includes("api.anthropic.com")) {
        if (!url.includes("after_id")) return response({ data: [{ id: "claude-one", max_input_tokens: 200000 }], has_more: true, last_id: "claude-one" });
        return response({ data: [{ id: "claude-two" }], has_more: false });
      }
      if (!url.includes("pageToken")) return response({ models: [{ name: "models/gemini-one", supportedGenerationMethods: ["generateContent"], inputTokenLimit: 1048576 }, { name: "models/embedding", supportedGenerationMethods: ["embedContent"] }], nextPageToken: "next" });
      return response({ models: [{ name: "models/gemini-two", supportedGenerationMethods: ["generateContent"] }] });
    }) as unknown as typeof fetch;
    const { service } = await setup(fetchMock);
    for (const protocol of ["openai", "openai-responses"] as const) {
      const list = await service.list({ protocol, baseUrl: "https://api.openai.com/v1/models", ...keyInput });
      expect(list.items).toEqual([{ id: "gpt-test", contextLength: null }, { id: "gpt-long", contextLength: 65536 }]);
    }
    expect((await service.list({ protocol: "anthropic", baseUrl: "https://api.anthropic.com/v1", ...keyInput })).items.map((item) => item.id)).toEqual(["claude-one", "claude-two"]);
    expect((await service.list({ protocol: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", ...keyInput })).items).toEqual([
      { id: "gemini-one", contextLength: 1048576 }, { id: "gemini-two", contextLength: null }]);
    expect(seen[0]!.url).toBe("https://api.openai.com/v1/models");
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer test-secret-key");
    expect(seen.some(({ url }) => url.includes("after_id=claude-one"))).toBe(true);
    expect(seen.some(({ url }) => url.includes("pageToken=next"))).toBe(true);
    expect(seen.some(({ url }) => url.includes("test-secret-key"))).toBe(false);
    expect(seen.every(({ headers }) => headers.get("cookie") === null)).toBe(true);
    expect(seen.find(({ url }) => url.includes("anthropic"))!.headers.get("anthropic-version")).toBe("2023-06-01");
    expect(seen.find(({ url }) => url.includes("googleapis"))!.headers.get("x-goog-api-key")).toBe("test-secret-key");
  });

  for (const protocol of ["openai", "openai-responses"] as const) {
    test(`${protocol} 使用 after 获取下一页模型，并在 has_more 为 false 时停止`, async () => {
      const urls: string[] = [];
      const fetchMock = (async (input: string | URL | Request) => {
        urls.push(input instanceof Request ? input.url : input.toString());
        if (urls.length === 1) {
          return response({ data: [{ id: "gpt-one" }], has_more: true, last_id: "gpt-one" });
        }
        return response({ data: [{ id: "gpt-one" }, { id: "gpt-two" }], has_more: false, last_id: "gpt-two" });
      }) as unknown as typeof fetch;
      const { service } = await setup(fetchMock);
      const root = "https://api.openai.com/v1";
      const baseUrl = protocol === "openai-responses" ? `${root}/responses` : root;
      const { items } = await service.list({ protocol, baseUrl, ...keyInput });

      expect(urls).toEqual([`${root}/models`, `${root}/models?after=gpt-one`]);
      expect(items.map((item) => item.id)).toEqual(["gpt-one", "gpt-two"]);
    });
  }

  test("上下文和最大输出长度分别默认 131072 和 32768，修改后回读和推理使用保存值", async () => {
    const { service } = await setup((async () => response({ data: [] })) as unknown as typeof fetch);
    const input = { protocol: "openai", baseUrl: "https://api.openai.com/v1", modelId: "gpt-test",
      reasoning: "auto", ...keyInput } as const;
    const defaults = { contextLength: 131_072, maxOutputTokens: 32_768 };
    expect(service.save(input, 1).config).toMatchObject(defaults);
    expect(service.forInference()).toMatchObject(defaults);
    const custom = { contextLength: 32_768, maxOutputTokens: 12_345 };
    service.save({ ...input, ...custom, apiKey: undefined }, 1);
    expect(service.get().config).toMatchObject(custom);
    expect(service.forInference()).toMatchObject({ ...custom, ...keyInput });
    for (const invalid of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "4096", null]) {
      expect(() => service.save({ ...input, maxOutputTokens: invalid as number }, 1)).toThrow("最大输出长度必须是正整数");
    }
    expect(service.get().config).toMatchObject(custom);
  });

  test("升级旧模型配置保留密钥和上下文，最大输出默认 32768", async () => {
    const { context, service } = await setup(fetch);
    service.save({ protocol: "openai", baseUrl: "https://api.openai.com/v1", modelId: "gpt-test",
      reasoning: "auto", contextLength: 32_768, ...keyInput }, 1);
    context.database.query("ALTER TABLE model_config DROP COLUMN max_output_tokens").run();
    context.database.query("DELETE FROM schema_migrations WHERE version = 12").run();
    expect(context.database.runMigrations().applied).toEqual([12]);
    expect(service.forInference()).toMatchObject({ contextLength: 32_768, maxOutputTokens: 32_768, ...keyInput });
  });

  test("保存只暴露 hasApiKey，密文可解密复用且换地址必须重新输入", async () => {
    const { context, service } = await setup((async () => response({ data: [] })) as unknown as typeof fetch);
    const saved = service.save({ protocol: "openai", baseUrl: "https://api.openai.com/v1", modelId: "gpt-test",
      reasoning: "medium", contextLength: 32768, ...keyInput }, 1);
    expect(saved.config.hasApiKey).toBe(true);
    expect(JSON.stringify(service.get())).not.toContain("test-secret-key");
    expect(JSON.stringify(service.get())).not.toContain("api_key_encrypted");
    const stored = context.database.query<{ api_key_encrypted: string }>("SELECT api_key_encrypted FROM model_config;").get()!;
    expect(stored.api_key_encrypted).not.toContain("test-secret-key");
    expect(stored.api_key_encrypted.startsWith("v1.")).toBe(true);
    expect(context.database.query("SELECT action, target, metadata_json FROM audit_logs WHERE action='model.save'").all())
      .toEqual([{ action: "model.save", target: "model_config", metadata_json: null }]);
    const listed = await service.list({ protocol: "openai", baseUrl: "https://api.openai.com/v1" });
    expect(listed.items).toEqual([]);
    expect(() => service.save({ protocol: "openai", baseUrl: "https://api.example.com/v1", modelId: "gpt-test",
      reasoning: "auto", contextLength: 1 }, 1)).toThrow("重新输入 API Key");
    expect(service.get().config?.baseUrl).toBe("https://api.openai.com/v1");
  });

  test("地址、上游错误、格式、15 秒超时控制与失败不覆盖配置", async () => {
    const { service } = await setup((async () => response({ data: [{ id: "x" }] })) as unknown as typeof fetch, 20);
    expect(() => service.save({ protocol: "openai", baseUrl: "http://remote.example/v1", modelId: "x", reasoning: "auto", contextLength: 1, ...keyInput }, 1)).toThrow("HTTPS");
    expect(() => service.save({ protocol: "openai", baseUrl: "https://user:pass@api.example.com/v1", modelId: "x", reasoning: "auto", contextLength: 1, ...keyInput }, 1)).toThrow("不含账号");
    await expect(service.list({ protocol: "openai", baseUrl: "https://api.example.com/v1", ...keyInput })).resolves.toEqual({ items: [{ id: "x", contextLength: null }] });
    const failing = new ModelConfigService(contexts[0]!.database, { encryptionKey: "ab".repeat(32), fetch: (async () => response({ message: "bad key" }, 401)) as unknown as typeof fetch });
    await expect(failing.list({ protocol: "openai", baseUrl: "https://api.example.com/v1", ...keyInput })).rejects.toMatchObject({ code: "MODEL_LIST_FAILED" });
    const malformed = new ModelConfigService(contexts[0]!.database, { encryptionKey: "ab".repeat(32), fetch: (async () => response({ wrong: [] })) as unknown as typeof fetch });
    await expect(malformed.list({ protocol: "openai", baseUrl: "https://api.example.com/v1", ...keyInput })).rejects.toMatchObject({ code: "MODEL_LIST_INVALID" });
    const slow = new ModelConfigService(contexts[0]!.database, { encryptionKey: "ab".repeat(32), requestTimeoutMs: 20,
      fetch: (async (_input: string | URL | Request, init?: RequestInit) => await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      })) as unknown as typeof fetch });
    await expect(slow.list({ protocol: "openai", baseUrl: "https://api.example.com/v1", ...keyInput })).rejects.toMatchObject({ code: "MODEL_LIST_TIMEOUT" });
    expect(service.get().config).toBeNull();
  });
});
