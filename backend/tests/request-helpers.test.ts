import { describe, expect, test } from "bun:test";
import { AppError } from "../src/common/common";
import { jsonBody, positiveIdParam, readWriteJson } from "../src/routes/request";

function fakeRequest(options: {
  url?: string;
  headers?: Record<string, string>;
  body?: unknown;
  jsonError?: unknown;
}) {
  const state = { jsonCalled: false };
  const request = {
    url: options.url ?? "https://blog.example/api/test",
    header(name: string) {
      const target = name.toLowerCase();
      for (const [key, value] of Object.entries(options.headers ?? {})) {
        if (key.toLowerCase() === target) return value;
      }
      return undefined;
    },
    async json() {
      state.jsonCalled = true;
      if (options.jsonError !== undefined) throw options.jsonError;
      return options.body;
    },
  };
  return { request, state };
}

describe("route request helpers", () => {
  test("jsonBody 返回普通 JSON 对象并区分 Content-Type 与内容错误", async () => {
    const valid = fakeRequest({ headers: { "Content-Type": "Application/JSON; charset=utf-8" }, body: { a: 1 } });
    expect(await jsonBody(valid.request)).toEqual({ a: 1 });

    const wrongType = fakeRequest({ headers: { "content-type": "text/plain" }, body: { a: 1 } });
    await expect(jsonBody(wrongType.request)).rejects.toMatchObject({
      name: "AppError",
      code: "INVALID_CONTENT_TYPE",
      message: "请使用 JSON 提交。",
      status: 400,
    });
    expect(wrongType.state.jsonCalled).toBe(false);

    for (const invalid of [
      fakeRequest({ headers: { "content-type": "application/json" }, jsonError: new SyntaxError("bad json") }),
      fakeRequest({ headers: { "content-type": "application/json" }, body: null }),
      fakeRequest({ headers: { "content-type": "application/json" }, body: [] }),
      fakeRequest({ headers: { "content-type": "application/json" }, body: "text" }),
    ]) {
      let failure: unknown;
      try {
        await jsonBody(invalid.request);
      } catch (error) {
        failure = error;
      }
      expect(failure).toBeInstanceOf(AppError);
      expect(failure).toMatchObject({ code: "INVALID_ARGUMENT", message: "请求内容不是有效 JSON 对象。", status: 400 });
    }
  });

  test("readWriteJson 在读取请求体之前拒绝跨站来源", async () => {
    const crossSite = fakeRequest({
      headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site", "content-type": "application/json" },
      body: { a: 1 },
    });
    await expect(readWriteJson(crossSite.request)).rejects.toMatchObject({ code: "CSRF_REJECTED", status: 403 });
    expect(crossSite.state.jsonCalled).toBe(false);

    const sameOrigin = fakeRequest({
      url: "https://blog.example/api/test",
      headers: { origin: "https://blog.example", "sec-fetch-site": "same-origin", "content-type": "application/json" },
      body: { a: 2 },
    });
    expect(await readWriteJson(sameOrigin.request)).toEqual({ a: 2 });
  });

  test("positiveIdParam 只接受正安全整数并带上调用方标签", () => {
    expect(positiveIdParam("42", "文章 ID")).toBe(42);
    for (const value of [undefined, "0", "-1", "1.5", "abc", String(Number.MAX_SAFE_INTEGER + 1)]) {
      let failure: unknown;
      try {
        positiveIdParam(value, "文章 ID");
      } catch (error) {
        failure = error;
      }
      expect(failure).toBeInstanceOf(AppError);
      expect(failure).toMatchObject({ code: "INVALID_ARGUMENT", message: "文章 ID 无效。", status: 400 });
    }
  });
});
