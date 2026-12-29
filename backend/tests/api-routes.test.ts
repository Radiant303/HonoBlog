import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import type { HealthService } from "../src/services";
import type { AuthService } from "../src/services/auth";
import type { AdminPostService } from "../src/services/posts/admin";
import type { ModelConfigService } from "../src/services/models";
import type { Operations } from "../src/services/operations";

function optionsForViewRoute(recorded: unknown[][], withOperations = true) {
  const healthService = {
    check: () => ({ status: "ok", database: "ok", migrationVersion: 1, requestId: "test-request" }),
  } as unknown as HealthService;
  const authService = {
    visitor: () => ({ key: "guest:view-key", cookie: "blog_visitor=guest-token; Path=/" }),
    requireAdmin: () => ({ id: 1, role: "admin" }),
  } as unknown as AuthService;
  const operations = withOperations
    ? ({
        overview: {
          record: (body: unknown, visitorKey: string) => { recorded.push([body, visitorKey]); },
        },
      } as unknown as Operations)
    : undefined;
  return {
    healthService,
    authService,
    adminPostService: {} as AdminPostService,
    modelConfigService: {} as ModelConfigService,
    operations,
  };
}

describe("createApiRoutes options mounting", () => {
  test("精简配置保留健康检查和问答入口，省略认证、管理和访问上报路由", async () => {
    const minimal = createApp({ healthService: optionsForViewRoute([], false).healthService });
    expect((await minimal.request("https://blog.example/api/health")).status).toBe(200);
    const chat = await minimal.request("https://blog.example/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "测试" }] }),
    });
    expect(chat.status).toBe(503);
    expect(await chat.json()).toMatchObject({ code: "MODEL_NOT_CONFIGURED" });
    expect((await minimal.request("https://blog.example/api/auth/me")).status).toBe(404);
    expect((await minimal.request("https://blog.example/api/admin/posts")).status).toBe(404);
    expect((await minimal.request("https://blog.example/api/public/views", { method: "POST" })).status).toBe(404);

    // 私有服务齐全但没有 operations 时仍不挂载公开访问上报路由。
    const withoutOperations = createApp(optionsForViewRoute([], false));
    expect((await withoutOperations.request("https://blog.example/api/public/views", { method: "POST" })).status).toBe(404);
    expect((await withoutOperations.request("https://blog.example/api/health")).status).toBe(200);
  });

  test("公开访问上报处理器保持来源校验、记录参数和响应头", async () => {
    const recorded: unknown[][] = [];
    const app = createApp(optionsForViewRoute(recorded));
    const payload = { eventId: "8d47c2b0-0000-4000-8000-000000000001", path: "/posts/example" };

    const rejected = await app.request("https://blog.example/api/public/views", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    expect(rejected.status).toBe(403);
    expect(await rejected.json()).toMatchObject({ code: "CSRF_REJECTED" });
    expect(recorded).toHaveLength(0);

    const accepted = await app.request("https://blog.example/api/public/views", {
      method: "POST",
      headers: {
        origin: "https://blog.example",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toEqual({ ok: true });
    expect(accepted.headers.get("cache-control")).toBe("private, no-store");
    expect(accepted.headers.get("set-cookie")).toContain("blog_visitor=guest-token");
    expect(recorded).toEqual([[payload, "guest:view-key"]]);
  });
});
