import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchHealth } from "../src/api/health";
import HealthView from "../src/views/HealthView.vue";

const successPayload = {
  status: "ok",
  database: "ok",
  migrationVersion: 1,
  requestId: "request-success",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("health API", () => {
  it("reads the same-origin health endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(successPayload));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchHealth()).resolves.toEqual(successPayload);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });

  it("preserves backend error semantics", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            code: "DATABASE_UNAVAILABLE",
            message: "数据库暂不可用。",
            requestId: "request-error",
          },
          503,
        ),
      ),
    );

    await expect(fetchHealth()).rejects.toMatchObject({
      code: "DATABASE_UNAVAILABLE",
      message: "数据库暂不可用。",
      status: 503,
      requestId: "request-error",
    });
  });
});

describe("HealthView", () => {
  it("shows the real database and migration state", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(successPayload)));

    const wrapper = mount(HealthView);
    await flushPromises();

    expect(wrapper.text()).toContain("后端连接正常，SQLite 可用。");
    expect(wrapper.text()).toContain("request-success");
    expect(wrapper.text()).toContain("迁移版本");
    wrapper.unmount();
  });

  it("健康检查期间禁用重试，卸载视图时取消请求", () => {
    const fetchMock = vi.fn<typeof fetch>(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const wrapper = mount(HealthView);
    const signal = fetchMock.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);
    expect(wrapper.get("button").attributes("disabled")).toBeDefined();
    wrapper.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("shows a network failure and can recover with a manual retry", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse(successPayload));
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(HealthView);
    await flushPromises();

    expect(wrapper.text()).toContain("后端连接失败。");
    expect(wrapper.text()).toContain("NETWORK_ERROR");
    expect(wrapper.text()).toContain("无法连接后端");

    await wrapper.get("button").trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("后端连接正常，SQLite 可用。");
    expect(wrapper.text()).not.toContain("NETWORK_ERROR");
    wrapper.unmount();
  });
});
