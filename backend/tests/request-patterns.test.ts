import { expect, test } from "bun:test";
import { assertSameOrigin } from "../src/routes/request";
import { AuthService } from "../src/services/auth";
import { OverviewService } from "../src/services/overview";
import { operationsFixture } from "./operations-fixture";

test("浏览事件限制 UUID 的版本和变体，页面路径最多两段，拒绝编码后的分隔符", async () => {
  const site = await operationsFixture();
  try {
    const overview = new OverviewService(site.database);
    const eventId = "12345678-1234-4000-a000-123456789abc";
    const record = (path: string, id = eventId) => overview.record({ path, eventId: id }, "guest");
    for (const [variant, path] of [["8", "/"], ["9", "/archives"], ["A", "/posts/sample-post"], ["b", "/friends"]] as const) {
      expect(() => record(path, eventId.replace("a000", variant + "000"))).not.toThrow();
    }
    for (const id of [
      eventId.replace("4000", "5000"), eventId.replace("a000", "c000"), eventId.replace("a000", "7000"),
      eventId.slice(1), eventId + "0", eventId.replace("abc", "abz"), eventId.replace("8-1", "-81"),
    ]) expect(() => record("/", id)).toThrow("浏览事件编号无效");
    for (const path of [
      "", "//", "archives", "/archives/", "/posts//sample-post", "/posts/sample-post/x", "/posts%2Fsample-post",
      "/posts/%5C", "/about?x", "/about#x", "/about%23x", "/about%3fx", "/about%00", "/about%1F", "/%",
      "/" + "a".repeat(1024),
    ]) expect(() => record(path)).toThrow("页面路径无效");
  } finally {
    site.cleanup();
  }
});

test("登录回跳保留后台参数，评论只接受指定页面和单段文章地址", async () => {
  const site = await operationsFixture();
  try {
    for (const [input, expected] of [
      ["/admin/posts?page=2#edit", "/admin/posts?page=2#edit"], ["/administrator", "/admin"],
      ["/friends?a=1", "/friends#comments"], ["/about", "/about#comments"], ["/posts/a", "/posts/a#comments"],
      ["/posts/", "/admin"], ["/posts/a/b", "/admin"], ["/admin/a\tb", "/admin"], ["//example.org", "/admin"],
    ] as const) expect((await site.login("owner", "", input)).location).toBe(expected);
  } finally {
    site.cleanup();
  }
});

test("GitHub 数值 ID 保留精度，用户名只允许内部连字符且最多 39 个字符", async () => {
  const site = await operationsFixture();
  try {
    let profile = "";
    const auth = new AuthService(site.database, {
      env: { GITHUB_CLIENT_ID: "client", GITHUB_CLIENT_SECRET: "secret", SESSION_SECRET: "s".repeat(40),
        GITHUB_CALLBACK_URL: "http://localhost/api/auth/github/callback" },
      fetch: (async url => String(url).includes("access_token")
        ? Response.json({ access_token: "test" }) : new Response(profile)) as typeof fetch,
    });
    function authorizeProfile(raw: string) {
      profile = raw;
      const start = auth.beginAuthorization({});
      return auth.completeAuthorization({
        state: new URL(start.authorizationUrl).searchParams.get("state")!, code: "test", cookieHeader: start.cookies[0],
      });
    }
    const authorize = (login: string) => authorizeProfile(JSON.stringify({ login, id: 123 }));
    const first = await authorizeProfile('{"login":"a", "id"\t: \n9007199254740993, "organization":{"id":77}}');
    expect(auth.repository.getUserByGithubId("9007199254740993")?.id).toBe(first.user.id);
    const longest = "a" + "-".repeat(37) + "9";
    expect((await authorize(longest)).user.login).toBe(longest);
    for (const login of ["", "-a", "a-", "a_b", "a".repeat(40)]) {
      await expect(authorize(login)).rejects.toThrow("GitHub 用户名无效");
    }
    await expect(authorizeProfile('{"login":"a","id":"123"}')).rejects.toThrow("数值 ID");
    await expect(authorizeProfile('{"login":"a","id":-123}')).rejects.toThrow("数值 ID");
    await expect(authorizeProfile('{"login":"a","other_id":123}')).rejects.toThrow("数值 ID");
  } finally {
    site.cleanup();
  }
});

test("代理主机允许 IPv6 和端口，含用户信息或路径时回退到请求来源", () => {
  function check(host: string, origin: string) {
    const headers = new Headers({ "x-forwarded-host": host, origin });
    return () => assertSameOrigin({ url: "https://site.example/", header: name => headers.get(name) ?? undefined });
  }
  expect(check("[::1]:8080", "https://[::1]:8080")).not.toThrow();
  expect(check("blog.example:8443", "https://blog.example:8443")).not.toThrow();
  expect(check("user@blog.example", "https://blog.example")).toThrow("请求来源无效");
  expect(check("blog.example/path", "https://site.example")).not.toThrow();
});
