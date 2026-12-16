import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import ToastHost from "../src/components/shared/ToastHost.vue";
import { useModelConfig } from "../src/composables/useModelConfig";

function setup() {
  let composable!: ReturnType<typeof useModelConfig>;
  const wrapper = mount(defineComponent({ setup() { composable = useModelConfig(); return () => h(ToastHost); } }));
  return { model: composable, wrapper };
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((done) => { resolve = done; }); return { promise, resolve }; }
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
afterEach(() => { vi.unstubAllGlobals(); });

describe("模型配置页面状态", () => {
  it("连接变化取消旧请求，迟到结果不回填，重新获取仅保留仍存在的选择", async () => {
    const first = deferred<Response>(), calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input); calls.push(url);
      const body = JSON.parse(String(init?.body ?? "{}")) as { protocol?: string };
      if (body.protocol === "anthropic") return Promise.resolve(response({ items: [{ id: "claude-one", contextLength: 200000 }, { id: "claude-two", contextLength: null }] }));
      return first.promise;
    }));
    const { model, wrapper } = setup(); model.apiKey.value = "not-a-real-key";
    expect(model.contextLength.value).toBe(131_072);
    expect(model.maxOutputTokens.value).toBe(32_768);
    const pending = model.fetchModels(); expect(model.loading.value).toBe(true);
    model.protocol.value = "anthropic"; model.connectionChanged("protocol"); first.resolve(response({ items: [{ id: "stale-model", contextLength: null }] })); await pending;
    expect(model.protocol.value).toBe("anthropic");
    expect(model.models.value).toEqual([]);
    expect(model.apiKey.value).toBe("");
    model.apiKey.value = "second-test-key"; await model.fetchModels();
    expect(model.modelId.value).toBe("");
    model.selectModel(model.models.value[0]!); expect(model.modelId.value).toBe("claude-one");
    expect(model.contextLength.value).toBe(131_072);
    await model.fetchModels(); expect(model.modelId.value).toBe("claude-one");
    expect(calls.every((url) => !url.includes("test-key") && !url.includes("real-key"))).toBe(true);
    wrapper.unmount();
  });

  it("回读后可直接调整最大输出长度，无需重新获取模型或填写密钥", async () => {
    const config = { protocol: "openai", baseUrl: "https://api.openai.com/v1",
      modelId: "custom", reasoning: "auto", contextLength: 32768, maxOutputTokens: 8192, hasApiKey: true };
    const request = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
      response({ config: { ...config, ...JSON.parse(String(init?.body ?? "{}")) } }));
    vi.stubGlobal("fetch", request);
    const { model, wrapper } = setup();
    await model.restore();
    expect(model.contextLength.value).toBe(32768);
    expect(model.maxOutputTokens.value).toBe(8192);
    for (const invalid of [0, -1, 0.1, Number.MAX_SAFE_INTEGER + 1]) {
      model.maxOutputTokens.value = invalid;
      expect(model.canSave.value).toBe(false);
    }
    model.maxOutputTokens.value = 12_345;
    await expect(model.save()).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    const saved = JSON.parse(String(request.mock.calls[1]![1]?.body));
    expect(saved).toMatchObject({ modelId: "custom", contextLength: 32768, maxOutputTokens: 12_345 });
    expect(saved).not.toHaveProperty("apiKey");
    model.connectionChanged("base");
    expect(model.canSave.value).toBe(false);
    wrapper.unmount();
  });

  it("保存后清空密钥，回读不包含密钥或密文", async () => {
    let savedBody = "";
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/models")) return response({ items: [{ id: "gpt-test", contextLength: 65536 }] });
      if (init?.method === "PUT") { savedBody = String(init.body); return response({ config: { protocol: "openai", baseUrl: "https://api.openai.com/v1", modelId: "gpt-test", reasoning: "medium", contextLength: 65536, hasApiKey: true } }); }
      return response({ config: null });
    }));
    const { model, wrapper } = setup(); await model.restore(); model.apiKey.value = "temporary-secret"; await model.fetchModels(); model.selectModel(model.models.value[0]!);
    expect(model.contextLength.value).toBe(65536);
    model.reasoning.value = "medium"; expect(model.canSave.value).toBe(true);
    await expect(model.save()).resolves.toBe(true);
    expect(model.apiKey.value).toBe(""); expect(model.hasApiKey.value).toBe(true);
    expect(savedBody).toContain('"modelId":"gpt-test"');
    expect(savedBody).toContain('"maxOutputTokens":32768');
    expect(savedBody).not.toContain("encrypted");
    expect(wrapper.text()).toContain("模型设置已保存");
    expect(wrapper.text()).not.toContain("temporary-secret");
    model.contextLength.value = 65537; expect(model.canSave.value).toBe(false);
    wrapper.unmount();
  });
});
