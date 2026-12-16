import { afterEach, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { SESSION_COOKIE } from "../src/common/auth";
import { OverviewService } from "../src/services/overview";
import { siteMidnight } from "../src/utils/site-time";
import { ask, fixture, scripted } from "./chat-fixtures";

type Site = Awaited<ReturnType<typeof fixture>>;
let site: Site;
afterEach(() => site?.cleanup());

function accountCookie() {
  const token = crypto.randomUUID();
  const tokenHash = createHmac("sha256", "x".repeat(40)).update(token).digest("hex");
  site.authService.repository.createSession({ tokenHash, userId: site.admin,
    expiresAt: new Date(Date.now() + 3600000).toISOString() }, new Date().toISOString());
  return `${SESSION_COOKIE}=${token}`;
}

function seed(count: number, visitor: string, user: number | null, time = Date.now()) {
  const insert = site.database.query(`INSERT INTO chat_usage
    (request_id, model_id, visitor_key, user_id, created_at, elapsed_ms, model_calls, tool_calls, usage_json, tools_json, status)
    VALUES (?, 'fixture', ?, ?, ?, 1, 1, 0, '[]', '[]', 'conversation')`);
  for (let i = 0; i < count; i++) insert.run(crypto.randomUUID(), visitor, user, new Date(time).toISOString());
}

const send = (cookie = "") => site.request(ask("你好"), undefined, { cookie });
const log = (res: Response) => site.log(res.headers.get("x-request-id")!);

test("问答日志保存当次协议和实际来源 IP，不将来源地址发送给模型或前台", async () => {
  const model = scripted(() => "你好！");
  site = await fixture(model.stream);
  const res = await site.app.request("/api/chat", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.99" },
    body: JSON.stringify(ask("你好")),
  }, { reader: "192.0.2.25" });
  const raw = await res.text();
  expect(log(res)).toMatchObject({ protocol: "openai", client_ip: "192.0.2.25" });
  expect(raw + JSON.stringify(model.requests)).not.toContain("192.0.2.25");
});

test("首次问答签发游客 Cookie，同一游客复用标识，伪造身份无效，模型看不到身份", async () => {
  const model = scripted(() => "你好！");
  site = await fixture(model.stream);
  const first = await send();
  await first.text();
  const cookie = first.headers.get("set-cookie")!.split(";")[0]!;
  const key = site.authService.visitor(cookie).key;
  expect(cookie).toStartWith("blog_visitor=");
  expect(log(first)).toMatchObject({ visitor_key: key, user_id: null });
  const second = await send(`${cookie}; ${SESSION_COOKIE}=invalid`);
  const raw = await second.text();
  expect(second.headers.get("set-cookie")).toBeNull();
  expect(log(second)).toMatchObject({ visitor_key: key, user_id: null });
  const forged = await send(cookie + "x");
  await forged.text();
  expect(log(forged)!.visitor_key).not.toBe(key);
  const spoof = await site.request({ ...ask("你好"), userId: site.admin, visitorKey: key });
  expect(spoof.status).toBe(400);
  expect(log(spoof)).toBeNull();
  for (const secret of [key, cookie.split("=")[1]!]) {
    expect(raw + JSON.stringify(model.requests)).not.toContain(secret);
  }
});

test("游客第 20 次提问在途时已占位，上一天不占额度，登录后账号独立计数", async () => {
  const wait = Promise.withResolvers<string>();
  const model = scripted(() => wait.promise);
  site = await fixture(model.stream);
  const { key, cookie } = site.authService.visitor();
  const guest = cookie!.split(";")[0]!;
  expect(new Date(siteMidnight(Date.parse("2026-12-31T16:00:00Z"))).toISOString()).toBe("2026-12-31T16:00:00.000Z");
  seed(1, key, null, siteMidnight(Date.now()) - 1);
  seed(19, key, null);
  const last = await send(guest);
  try {
    expect(log(last)).toMatchObject({ status: "running", visitor_key: key });
    const rejected = await send(guest);
    expect(rejected.status).toBe(429);
    expect(await rejected.json()).toMatchObject({ code: "DAILY_QUOTA_EXCEEDED", retryable: false,
      message: expect.stringContaining("20") });
    expect(log(rejected)).toBeNull();
  } finally { wait.resolve("好的"); }
  await last.text();
  expect(log(last)!.status).toBe("conversation");
  expect(model.requests).toHaveLength(1);
  const other = await send(site.authService.visitor().cookie!);
  expect(other.status).toBe(200);
  await other.text();
  const login = await send(`${guest}; ${accountCookie()}`);
  await login.text();
  expect(log(login)).toMatchObject({ visitor_key: key, user_id: site.admin });
});

test("同一账号换浏览器、换会话共享 100 次额度，游客不受影响", async () => {
  site = await fixture(scripted(() => "好").stream);
  const visitor = site.authService.visitor();
  seed(99, visitor.key, site.admin);
  const last = await send(accountCookie());
  await last.text();
  expect(log(last)!.visitor_key).not.toBe(visitor.key);
  expect(log(last)!.user_id).toBe(site.admin);
  const blocked = await send(accountCookie());
  expect(blocked.status).toBe(429);
  expect(await blocked.json()).toMatchObject({ code: "DAILY_QUOTA_EXCEEDED", message: expect.stringContaining("100") });
  const guest = await send(visitor.cookie!);
  await guest.text();
  expect(log(guest)).toMatchObject({ visitor_key: visitor.key, user_id: null });
  expect(new OverviewService(site.database).read().chat).toMatchObject({ guests: 1, accounts: 1, requests: 101 });
});

test("同一个来源的有效游客分别限流，首次提问也计入每分钟 10 次", async () => {
  site = await fixture(scripted(() => "好").stream);
  const first = await send();
  await first.text();
  const cookie = first.headers.get("set-cookie")!.split(";")[0]!;
  for (let i = 1; i < 10; i++) await (await send(cookie)).text();
  expect(await (await send(cookie)).json()).toMatchObject({ code: "RATE_LIMITED", retryable: true });
  const second = await send(site.authService.visitor().cookie!);
  await second.text();
  expect(second.status).toBe(200);
});

test("升级 V12 保留历史用量，未知身份不计入人数，开流前失败不扣次数", async () => {
  site = await fixture(undefined, null);
  const db = site.database;
  for (const sql of ["DROP INDEX idx_chat_usage_guest_time", "DROP INDEX idx_chat_usage_user_time",
    "ALTER TABLE chat_usage DROP COLUMN visitor_key", "ALTER TABLE chat_usage DROP COLUMN user_id",
    "DELETE FROM schema_migrations WHERE version = 13"]) db.query(sql).run();
  db.query(`INSERT INTO chat_usage (request_id, model_id, elapsed_ms, model_calls, tool_calls, usage_json, tools_json, status)
    VALUES ('legacy', 'test', 10, 1, 0, '[{"input":30,"output":5,"source":"provider"}]', '[]', 'answer')`).run();
  expect(db.runMigrations().applied).toEqual([13]);
  expect(db.runMigrations().applied).toEqual([]);
  expect(db.check().ok).toBe(true);
  expect(site.log("legacy")).toMatchObject({ user_id: null, visitor_key: null });
  const res = await send();
  expect(res.status).toBe(503);
  expect(log(res)).toBeNull();
  expect(new OverviewService(db).read().chat).toEqual({ requests: 1, inputTokens: 30, outputTokens: 5,
    guests: 0, accounts: 0, unattributed: 1, incomplete: 0 });
});
