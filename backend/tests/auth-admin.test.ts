import { afterEach, describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { createApp } from "../src/app";
import { createDatabase, PostRepository } from "../src/database";
import { AuthService } from "../src/services/auth";
import { assertSameOrigin } from "../src/routes/request";
import { AdminPostService } from "../src/services/posts/admin";
import { PostQueryService } from "../src/services/posts/query";
import { PostWriteService } from "../src/services/posts/write";
import { HealthService } from "../src/services";
import { SiteQueryService } from "../src/services/site";
import { SiteRepository } from "../src/database/site";
import { ModelConfigService } from "../src/services/models";
import { PostTools } from "../src/services/agents";
import { createTestContext, inputFromPost, postInput, seedSamples, type TestContext } from "./helpers";

const password = "correct horse battery staple";
const env = { GITHUB_CLIENT_ID: "client", GITHUB_CLIENT_SECRET: "secret",
  GITHUB_CALLBACK_URL: "https://blog.example/api/auth/github/callback",
  SESSION_SECRET: "session-secret-that-is-long-enough-123", ADMIN_PASSWORD_MD5: createHash("md5").update(password).digest("hex") };
const contexts: TestContext[] = [];
afterEach(() => { while (contexts.length) contexts.pop()!.cleanup(); });
interface Profile { id: string; login: string; name?: string | null; email?: string | null; avatar_url?: string | null; html_url?: string; }
function github(profileByCode: Record<string, Profile | null>): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes("access_token")) {
      const body = JSON.parse(String(init?.body)) as { code: string };
      return Response.json({ access_token: `token-for-${body.code}` });
    }
    if (url === "https://api.github.com/user") {
      const code = String(init?.headers && new Headers(init.headers).get("authorization")).replace("Bearer token-for-", "");
      const profile = profileByCode[code];
      if (!profile) return Response.json({ message: "failure" }, { status: 401 });
      const { id, ...rest } = profile;
      const raw = `${JSON.stringify(rest).slice(0, -1)},"id":${id}}`;
      return new Response(raw, { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}
async function setup(profiles: Record<string, Profile | null>, options: { withPost?: boolean; sessionDays?: number } = {}) {
  const context = await createTestContext(false); contexts.push(context);
  if (options.withPost) await context.write.createPublished(postInput());
  const auth = new AuthService(context.database, { env, fetch: github(profiles), cookieSecure: false, sessionDays: options.sessionDays });
  return { context, auth };
}
async function authorize(auth: AuthService, code: string, setupPassword?: string, returnTo = "/admin/posts") {
  const start = auth.beginAuthorization({ returnTo, setupPassword });
  const browser = start.cookies[0]!.split(";")[0]!;
  const result = await auth.completeAuthorization({ state: new URL(start.authorizationUrl).searchParams.get("state")!, code, cookieHeader: browser });
  return { ...result, cookie: result.cookies[0]!.split(";")[0]! };
}
function appFor(context: TestContext, auth: AuthService) {
  const adminPosts = new AdminPostService(context.database, context.repository, context.write);
  const models = new ModelConfigService(context.database, { encryptionKey: "a".repeat(64) });
  return createApp({ healthService: new HealthService(context.database), postQueryService: context.query,
    siteQueryService: context.site, authService: auth, adminPostService: adminPosts, modelConfigService: models,
    adminHtml: "<html><head><meta name=robots content=noindex></head><body>admin</body></html>" });
}
const writeHeaders = { origin: "http://localhost", "sec-fetch-site": "same-origin", "content-type": "application/json" };

describe("GitHub OAuth、唯一管理员与会话", () => {
  test("已有文章时空库初始化，失败不占管理员，前两名并发角色唯一", async () => {
    const { context, auth } = await setup({ first: { id: "9007199254740993", login: "first", name: "  ", email: null },
      second: { id: "2", login: "second", email: "same@example.test" }, third: { id: "3", login: "third", email: "same@example.test" } }, { withPost: true });
    expect(context.repository.getPublicBySlug("sample-post")).not.toBeNull();
    expect(() => auth.beginAuthorization({ setupPassword: "bad" })).toThrow("初始化口令");
    expect(auth.repository.countUsers()).toBe(0);
    expect(() => auth.beginAuthorization({})).toThrow("初始化口令");
    const first = auth.beginAuthorization({ setupPassword: password, returnTo: "/admin/posts" });
    const second = auth.beginAuthorization({ setupPassword: password, returnTo: "/admin/posts" });
    const complete = (start: ReturnType<AuthService["beginAuthorization"]>, code: string) => auth.completeAuthorization({
      state: new URL(start.authorizationUrl).searchParams.get("state")!, code, cookieHeader: start.cookies[0]!.split(";")[0] });
    const one = await complete(first, "first"), two = await complete(second, "second");
    expect(one.user.role).toBe("admin");
    expect("githubUserId" in one.user).toBe(false);
    expect(auth.repository.getUserByGithubId("9007199254740993")?.id).toBe(one.user.id);
    expect(one.user.displayName).toBe("first");
    expect(two.user.role).toBe("user");
    expect(auth.repository.countAdmins()).toBe(1);
    expect((await authorize(auth, "third")).user.role).toBe("user");
    expect(auth.repository.countUsers()).toBe(3);
    expect(first.cookies[0]).toContain("HttpOnly");
    expect(first.cookies[0]).toContain("SameSite=Lax");
    expect(one.cookies[0]).toContain("honoblog_session=");
    expect(auth.repository.countUsers()).toBe(3);
  });

  test("资料失败、state 重放、同 ID 重试及资料同步不改角色", async () => {
    const { auth } = await setup({ failure: null, retry: { id: "1", login: "old", name: "Old", email: "a@b" },
      updated: { id: "1", login: "new-login", name: " New name ", email: "different@example", avatar_url: "https://avatars.githubusercontent.com/u/1?v=4" } });
    const start = auth.beginAuthorization({ setupPassword: password });
    const input = { state: new URL(start.authorizationUrl).searchParams.get("state")!, code: "failure", cookieHeader: start.cookies[0]!.split(";")[0] };
    await expect(auth.completeAuthorization(input)).rejects.toMatchObject({ code: "GITHUB_PROFILE_FAILED" });
    expect(auth.repository.countUsers()).toBe(0);
    await expect(auth.completeAuthorization(input)).rejects.toMatchObject({ code: "OAUTH_INVALID" });
    const first = await authorize(auth, "retry", password);
    const second = await authorize(auth, "updated");
    expect(second.user.id).toBe(first.user.id);
    expect(second.user.role).toBe("admin");
    expect(second.user.login).toBe("new-login");
    expect(second.user.displayName).toBe("New name");
    expect(auth.repository.countUsers()).toBe(1);
    expect(auth.repository.countAdmins()).toBe(1);
    expect(contexts[0]!.database.query("SELECT COUNT(*) AS count FROM sessions;").get()!).toEqual({ count: 2 });
  });

  test("会话恢复、退出与匿名/普通用户/管理员权限和 HTML 保护", async () => {
    const { context, auth } = await setup({ admin: { id: "1", login: "admin" }, user: { id: "2", login: "user" } });
    const admin = await authorize(auth, "admin", password), user = await authorize(auth, "user");
    expect(auth.me(admin.cookie)).toEqual({ needsSetup: false, user: admin.user });
    expect(auth.me().user).toBeNull();
    const app = appFor(context, auth);
    expect((await app.request("/api/admin/posts")).status).toBe(401);
    expect((await app.request("/api/admin/posts", { headers: { cookie: user.cookie } })).status).toBe(403);
    expect((await app.request("/api/admin/posts", { headers: { cookie: admin.cookie } })).status).toBe(200);
    expect((await app.request("/api/admin/model-config", { headers: { cookie: user.cookie } })).status).toBe(403);
    for (const [method, path] of [["POST", "/api/admin/posts"], ["PUT", "/api/admin/posts/1"], ["DELETE", "/api/admin/posts/1"], ["POST", "/api/admin/model-config/models"], ["PUT", "/api/admin/model-config"]] as const) {
      const request = { method, headers: { ...writeHeaders, cookie: user.cookie }, body: "{}" };
      expect((await app.request(path, request)).status).toBe(403);
      expect((await app.request(path, { ...request, headers: writeHeaders })).status).toBe(401);
    }
    expect((await app.request("/admin/posts")).headers.get("location")).toContain("/admin/login");
    expect((await app.request("/admin/posts", { headers: { cookie: user.cookie } })).headers.get("location")).toContain("forbidden");
    const page = await app.request("/admin/posts", { headers: { cookie: admin.cookie } });
    expect(page.status).toBe(200);
    expect(page.headers.get("x-robots-tag")).toContain("noindex");
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect((await app.request("/api/auth/logout", { method: "POST", headers: { ...writeHeaders, cookie: admin.cookie }, body: "{}" })).status).toBe(200);
    expect(auth.me(admin.cookie).user).toBeNull();
    expect((await app.request("/api/admin/posts", { method: "POST", headers: writeHeaders, body: "{}" })).status).toBe(401);
    expect((await app.request("/api/auth/github", { method: "POST", headers: { ...writeHeaders, origin: "https://evil.example" }, body: "{}" })).status).toBe(403);
  });

  test("取消授权、写事务回滚、过期会话和移除初始化口令", async () => {
    const { context, auth } = await setup({ admin: { id: "1", login: "admin" } });
    const app = appFor(context, auth);
    expect((await app.request("/api/auth/github/callback?error=access_denied")).status).toBe(302);
    expect(auth.repository.countUsers()).toBe(0);
    // 模拟管理员已插入、初始化校验值已清理，但会话写入失败的情况。
    context.database.query("CREATE TRIGGER reject_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'forced rollback'); END;").run();
    await expect(authorize(auth, "admin", password)).rejects.toThrow();
    context.database.query("DROP TRIGGER reject_session;").run();
    expect(auth.repository.countUsers()).toBe(0);
    expect(auth.repository.setupVerifier()).toBeDefined();
    expect(context.database.query("SELECT COUNT(*) AS count FROM sessions;").get()!).toEqual({ count: 0 });
    const admin = await authorize(auth, "admin", password);
    expect(auth.repository.setupVerifier()).toBeUndefined();
    const restarted = new AuthService(context.database, { env: { ...env, ADMIN_PASSWORD_MD5: undefined }, fetch: github({ admin: { id: "1", login: "admin" } }), cookieSecure: false });
    expect((await authorize(restarted, "admin")).user.role).toBe("admin");
    const expiring = new AuthService(context.database, { env, now: () => new Date(Date.now() + 8 * 86_400_000), cookieSecure: false });
    expect(expiring.repository.setupVerifier()).toBeUndefined();
    expect(expiring.me(admin.cookie).user).toBeNull();
  });

  test("首次注册前清空部署配置并重启，授权失败可重试，成功后不再保留初始化校验值", async () => {
    const { context, auth } = await setup({});
    const saved = auth.repository.setupVerifier();
    expect(saved).toHaveLength(64);
    expect(saved).not.toContain(env.ADMIN_PASSWORD_MD5);
    context.database.close();
    const database = createDatabase({ path: context.database.databasePath });
    try {
      database.runMigrations();
      const restarted = new AuthService(database, {
        env: { ...env, ADMIN_PASSWORD_MD5: "" },
        fetch: github({ cancelled: null, owner: { id: "1", login: "owner" } }),
      });
      expect(() => restarted.beginAuthorization({ setupPassword: "wrong" })).toThrow("初始化口令");
      await expect(authorize(restarted, "cancelled", password)).rejects.toMatchObject({ code: "GITHUB_PROFILE_FAILED" });
      expect(restarted.repository.setupVerifier()).toBe(saved);
      expect((await authorize(restarted, "owner", password)).user.role).toBe("admin");
      expect(restarted.repository.setupVerifier()).toBeUndefined();
      expect((await authorize(restarted, "owner")).user.role).toBe("admin");
    } finally { database.close(); }
  });

  test("空库缺少口令时拒绝初始化，重新部署可在注册前更换口令", async () => {
    const context = await createTestContext(false); contexts.push(context);
    const empty = new AuthService(context.database, { env: { ...env, ADMIN_PASSWORD_MD5: "" } });
    expect(() => empty.beginAuthorization({ setupPassword: password })).toThrow("初始化口令");
    const first = new AuthService(context.database, { env });
    const rotated = new AuthService(context.database, {
      env: { ...env, ADMIN_PASSWORD_MD5: createHash("md5").update("replacement").digest("hex") },
      fetch: github({ owner: { id: "1", login: "owner" } }),
    });
    expect(() => first.beginAuthorization({ setupPassword: password })).toThrow("初始化口令");
    expect((await authorize(rotated, "owner", "replacement")).user.role).toBe("admin");
    expect(first.repository.setupVerifier()).toBeUndefined();
  });

  test("缺少唯一管理员时失败关闭而不是提升下一个登录者", async () => {
    const { context, auth } = await setup({ admin: { id: "1", login: "admin" }, next: { id: "2", login: "next" } });
    await authorize(auth, "admin", password);
    context.database.query("DELETE FROM users WHERE role = 'admin';").run();
    auth.repository.createUser({ githubUserId: "99", login: "orphan", displayName: "orphan", avatarUrl: null, profileUrl: null }, "user", new Date().toISOString());
    await expect(authorize(auth, "next")).rejects.toMatchObject({ code: "ADMIN_STATE_INVALID" });
    expect(context.database.query("SELECT COUNT(*) AS count FROM users;").get()!).toEqual({ count: 1 });
  });

  test("GitHub OAuth 配置存入 SQLite：初始化写入、后台更新、旧密钥沿用与环境变量非必需", async () => {
    const context = await createTestContext(false); contexts.push(context);
    const encryptionKey = randomBytes(32).toString("hex");
    const noEnv = { ...env, GITHUB_CLIENT_ID: undefined, GITHUB_CLIENT_SECRET: undefined, GITHUB_CALLBACK_URL: undefined, MODEL_CONFIG_ENCRYPTION_KEY: encryptionKey };
    const calls: { url: string; body: string }[] = [];
    const baseFetch = github({ first: { id: "1", login: "first", name: "First" }, second: { id: "2", login: "second", name: "Second" } });
    const recordingFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input instanceof Request ? input.url : input), body: String(init?.body ?? "") });
      return baseFetch(input, init);
    }) as typeof fetch;
    const auth = new AuthService(context.database, { env: noEnv, fetch: recordingFetch, cookieSecure: false });
    expect(auth.configured()).toBe(false);
    expect(auth.oauthStatus()).toMatchObject({ configured: false, clientId: null, callbackUrl: null, hasClientSecret: false, source: null });
    expect(() => auth.beginAuthorization({ setupPassword: password })).toThrow("尚未配置");
    expect(() => auth.beginAuthorization({ setupPassword: password,
      oauth: { clientId: "db-client", clientSecret: "db-secret", callbackUrl: "https://blog.example/wrong/callback" } })).toThrow("回调地址");
    const app = appFor(context, auth);
    expect(await (await app.request("/api/auth/status")).json()).toEqual({ configured: false, needsSetup: true });
    const beginResponse = await app.request("/api/auth/github", { method: "POST", headers: writeHeaders,
      body: JSON.stringify({ setupPassword: password, returnTo: "/admin",
        oauth: { clientId: "db-client", clientSecret: "db-secret", callbackUrl: "https://blog.example/api/auth/github/callback" } }) });
    expect(beginResponse.status).toBe(200);
    const authorization = new URL((await beginResponse.json() as { authorizationUrl: string }).authorizationUrl);
    expect(authorization.searchParams.get("client_id")).toBe("db-client");
    expect(authorization.searchParams.get("redirect_uri")).toBe("https://blog.example/api/auth/github/callback");
    const browserCookie = beginResponse.headers.getSetCookie().find((value) => value.startsWith("honoblog_oauth="))!.split(";")[0]!;
    const stored = context.database.query<{ client_id: string; client_secret_encrypted: string; callback_url: string }>("SELECT * FROM oauth_config WHERE id = 1;").get()!;
    expect(stored).toMatchObject({ client_id: "db-client", callback_url: "https://blog.example/api/auth/github/callback" });
    expect(stored.client_secret_encrypted).not.toContain("db-secret");
    expect(stored.client_secret_encrypted.startsWith("v1.")).toBe(true);
    const first = await auth.completeAuthorization({ state: authorization.searchParams.get("state")!, code: "first", cookieHeader: browserCookie });
    expect(first.user.role).toBe("admin");
    expect(JSON.parse(calls.find((call) => call.url.includes("access_token"))!.body)).toMatchObject({
      client_id: "db-client", client_secret: "db-secret", redirect_uri: "https://blog.example/api/auth/github/callback" });
    expect(auth.oauthStatus()).toMatchObject({ configured: true, clientId: "db-client", callbackUrl: "https://blog.example/api/auth/github/callback",
      hasClientSecret: true, source: "database" });
    expect(JSON.stringify(auth.oauthStatus())).not.toContain("db-secret");
    expect(await (await app.request("/api/auth/status")).json()).toEqual({ configured: true, needsSetup: false });

    const adminCookie = first.cookies[0]!.split(";")[0]!;
    const secondStart = auth.beginAuthorization({ returnTo: "/" });
    const second = await auth.completeAuthorization({ state: new URL(secondStart.authorizationUrl).searchParams.get("state")!,
      code: "second", cookieHeader: secondStart.cookies[0]!.split(";")[0]! });
    expect(second.user.role).toBe("user");
    const body = { clientId: "db-client-2", clientSecret: "db-secret-2", callbackUrl: "https://blog.example/api/auth/github/callback" };
    expect((await app.request("/api/admin/oauth", { method: "PUT", headers: { ...writeHeaders, cookie: second.cookies[0]!.split(";")[0]! }, body: JSON.stringify(body) })).status).toBe(403);
    expect((await app.request("/api/admin/oauth", { method: "PUT", headers: writeHeaders, body: JSON.stringify(body) })).status).toBe(401);
    expect((await app.request("/api/admin/oauth", { method: "PUT", headers: { ...writeHeaders, cookie: adminCookie },
      body: JSON.stringify({ ...body, callbackUrl: "https://blog.example/api/auth/wrong" }) })).status).toBe(400);
    const changed = await app.request("/api/admin/oauth", { method: "PUT", headers: { ...writeHeaders, cookie: adminCookie },
      body: JSON.stringify({ ...body, clientSecret: "db-secret-2" }) });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ configured: true, clientId: "db-client-2", hasClientSecret: true, source: "database" });
    const kept = await app.request("/api/admin/oauth", { method: "PUT", headers: { ...writeHeaders, cookie: adminCookie },
      body: JSON.stringify({ clientId: "db-client-3", callbackUrl: "https://blog.example/api/auth/github/callback" }) });
    expect(kept.status).toBe(200);
    expect(await kept.json()).toMatchObject({ clientId: "db-client-3", hasClientSecret: true });

    const restarted = new AuthService(context.database, { env: { ...noEnv, ADMIN_PASSWORD_MD5: undefined }, fetch: recordingFetch, cookieSecure: false });
    expect(restarted.configured()).toBe(true);
    const next = restarted.beginAuthorization({ returnTo: "/admin" });
    expect(new URL(next.authorizationUrl).searchParams.get("client_id")).toBe("db-client-3");
    const loggedIn = await restarted.completeAuthorization({ state: new URL(next.authorizationUrl).searchParams.get("state")!,
      code: "second", cookieHeader: next.cookies[0]!.split(";")[0]! });
    expect(loggedIn.user.role).toBe("user");
    expect(JSON.parse(calls.filter((call) => call.url.includes("access_token")).at(-1)!.body)).toMatchObject({ client_id: "db-client-3", client_secret: "db-secret-2" });
    const audits = context.database.query<{ action: string; metadata_json: string | null }>("SELECT action, metadata_json FROM audit_logs WHERE action = 'oauth.update' ORDER BY id;").all();
    expect(audits.length).toBeGreaterThanOrEqual(2);
    expect(audits.every((row) => row.metadata_json === null)).toBe(true);
    expect(JSON.stringify(audits) + JSON.stringify(stored)).not.toContain("db-secret");
  });
});

describe("管理文章发布、公开边界与工具一致性", () => {
  test("草稿→发布→改 slug/标签→撤回，冲突与批量软删除", async () => {
    const { context, auth } = await setup({ admin: { id: "1", login: "admin" } });
    const admin = await authorize(auth, "admin", password), app = appFor(context, auth), tools = new PostTools(context.query);
    const headers = { ...writeHeaders, cookie: admin.cookie };
    const createdResponse = await app.request("/api/admin/posts", { method: "POST", headers, body: JSON.stringify({ status: "draft", post: postInput({ slug: "stage-four", tags: [{ name: "old" }] }) }) });
    expect(createdResponse.status).toBe(201);
    let post = (await createdResponse.json() as any).post;
    expect((await app.request("/api/public/posts/stage-four")).status).toBe(404);
    expect(tools.readPost.execute({ slug: "stage-four" }, context.runtime)).toMatchObject({ code: "NOT_FOUND" });
    post = (await (await app.request(`/api/admin/posts/${post.id}`, { method: "PUT", headers, body: JSON.stringify({ status: "published", version: post.version, post: inputFromPost(post) }) })).json() as any).post;
    expect((await app.request("/api/public/posts/stage-four")).status).toBe(200);
    const read = tools.readPost.execute({ slug: "stage-four" }, context.runtime);
    expect("text" in read && read.text).toContain("正文内容");
    const changed = inputFromPost(post, { slug: "stage-four-renamed", tags: [{ name: "new", slug: "new" }] });
    post = (await (await app.request(`/api/admin/posts/${post.id}`, { method: "PUT", headers, body: JSON.stringify({ status: "published", version: post.version, post: changed }) })).json() as any).post;
    expect((await app.request("/api/public/posts/stage-four")).status).toBe(404);
    expect((await app.request("/api/public/posts/stage-four-renamed")).status).toBe(200);
    expect((await app.request(`/api/public/posts/stage-four-renamed`, { headers })).status).toBe(200);
    post = (await (await app.request(`/api/admin/posts/${post.id}`, { method: "PUT", headers, body: JSON.stringify({ status: "draft", version: post.version, post: inputFromPost(post, { title: "撤回时保留编辑" }) }) })).json() as any).post;
    expect(post.title).toBe("撤回时保留编辑");
    expect(post.status).toBe("draft");
    expect((await app.request("/api/public/posts/stage-four-renamed")).status).toBe(404);
    expect(tools.readPost.execute({ slug: "stage-four-renamed" }, context.runtime)).toMatchObject({ code: "NOT_FOUND" });
    expect((await app.request(`/api/admin/posts/${post.id}`, { method: "PUT", headers, body: JSON.stringify({ status: "published", version: 1, post: inputFromPost(post) }) })).status).toBe(409);
    const second = await context.write.createPublished(postInput({ slug: "other" }));
    expect((await app.request("/api/admin/posts", { method: "POST", headers, body: JSON.stringify({ status: "draft", post: postInput({ slug: "other" }) }) })).status).toBe(409);
    const deletion = await app.request("/api/admin/posts/bulk-delete", { method: "POST", headers, body: JSON.stringify({ items: [{ id: post.id, version: post.version }, { id: second.id, version: second.version }] }) });
    expect(deletion.status).toBe(200);
    expect((await app.request("/api/public/posts/other")).status).toBe(404);
    expect(await (await app.request("/rss.xml")).text()).not.toContain("stage-four-renamed");
    expect(await (await app.request("/sitemap.xml")).text()).not.toContain("stage-four-renamed");
  });

  test("保存与撤回原子提交，版本必填，并发编辑只允许一个成功", async () => {
    const { context, auth } = await setup({ admin: { id: "1", login: "admin" } });
    const admin = await authorize(auth, "admin", password), app = appFor(context, auth);
    const headers = { ...writeHeaders, cookie: admin.cookie };
    const created = await app.request("/api/admin/posts", { method: "POST", headers,
      body: JSON.stringify({ status: "published", post: postInput({ slug: "atomic-post", title: "原题" }) }) });
    let post = (await created.json() as any).post;
    expect(post.version).toBe(1);
    const send = (body: unknown, method = "PUT") => app.request(`/api/admin/posts/${post.id}`, { method, headers, body: JSON.stringify(body) });
    expect((await send({ status: "draft", post: inputFromPost(post) })).status).toBe(400);
    expect((await app.request(`/api/admin/posts/${post.id}/unpublish`, { method: "POST", headers, body: "{}" })).status).toBe(400);
    expect((await send({}, "DELETE")).status).toBe(400);
    expect(context.repository.getById(post.id)).toMatchObject({ status: "published", version: 1 });
    context.database.query(`CREATE TRIGGER reject_withdraw BEFORE UPDATE OF status ON posts
      WHEN NEW.status = 'draft' BEGIN SELECT RAISE(ABORT, 'forced withdraw failure'); END;`).run();
    expect((await send({ status: "draft", version: post.version, post: inputFromPost(post, { title: "不应提交" }) })).status).toBe(500);
    context.database.query("DROP TRIGGER reject_withdraw;").run();
    expect(context.repository.getById(post.id)).toMatchObject({ title: "原题", status: "published", version: 1 });
    expect((await app.request("/api/public/posts/atomic-post")).status).toBe(200);
    const withdrawn = await send({ status: "draft", version: post.version, post: inputFromPost(post, { title: "撤回并修改", contentMarkdown: "撤回后的正文。" }) });
    expect(withdrawn.status).toBe(200);
    post = (await withdrawn.json() as any).post;
    expect(post).toMatchObject({ title: "撤回并修改", status: "draft", version: 2 });
    expect((await app.request("/api/public/posts/atomic-post")).status).toBe(404);
    const republished = await app.request(`/api/admin/posts/${post.id}/publish`, { method: "POST", headers, body: JSON.stringify({ version: post.version }) });
    post = (await republished.json() as any).post;
    expect(post.version).toBe(3);
    const edits = await Promise.all([
      send({ status: "published", version: post.version, post: inputFromPost(post, { title: "并发甲", contentMarkdown: "甲正文。" }) }),
      send({ status: "published", version: post.version, post: inputFromPost(post, { title: "并发乙", contentMarkdown: "乙正文。" }) }),
    ]);
    expect(edits.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = edits[0].status === 200 ? "并发甲" : "并发乙";
    expect(context.repository.getById(post.id)).toMatchObject({ title: winner, version: 4 });
    expect(context.query.getPost("atomic-post").title).toBe(winner);
  });
});

test("同源校验兼容 HTTPS 反向代理并拒绝跨站请求", () => {
  const check = (url: string, headers: Record<string, string>) => () =>
    assertSameOrigin({ url, header: (name) => headers[name.toLowerCase()] });
  expect(check("http://127.0.0.1:15565/api/auth/github", { origin: "https://blog.example", "sec-fetch-site": "same-origin", "x-forwarded-proto": "https", "x-forwarded-host": "blog.example" })).not.toThrow();
  expect(check("http://127.0.0.1:15565/x", { origin: "https://blog.example", "x-forwarded-proto": "https", "x-forwarded-host": "blog.example" })).not.toThrow();
  expect(check("http://127.0.0.1:15565/api/auth/github", { origin: "https://evil.example", "sec-fetch-site": "same-origin" })).toThrow("请求来源无效");
  expect(check("http://127.0.0.1:15565/api/auth/github", { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).toThrow("请求来源无效");
  expect(check("http://127.0.0.1:15565/api/auth/github", { origin: "https://evil.example", "sec-fetch-site": "same-site" })).toThrow("请求来源无效");
  expect(check("http://127.0.0.1:15565/x", { origin: "https://evil.example" })).toThrow("请求来源无效");
  expect(check("http://127.0.0.1:15565/x", {})).toThrow("缺少请求来源校验信息");
});
