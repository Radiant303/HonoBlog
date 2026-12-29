import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { readdirSync } from "node:fs";
import { createConnection } from "node:net";
import { resolve } from "node:path";
import { SESSION_COOKIE } from "../src/common/auth";
import { createDatabase } from "../src/database/connection";
import { AuthRepository } from "../src/database/auth";

// 只在新解压的临时目录中运行发布程序。测试进程负责准备数据，子进程不能借用仓库依赖。
const bundle = process.argv[2];
assert(bundle, "请指定解压后的发布包目录");
const root = resolve(bundle);
assert(!readdirSync(root, { recursive: true, withFileTypes: true }).some(file => file.name === "node_modules"));
const databasePath = resolve(root, "smoke.sqlite");
assert(!await Bun.file(databasePath).exists());
const secret = randomBytes(32).toString("hex");
const token = randomBytes(32).toString("base64url");
const db = createDatabase({ path: databasePath });
try {
  db.runMigrations();
  const auth = new AuthRepository(db);
  const now = new Date().toISOString();
  const userId = auth.createUser({ githubUserId: "1", login: "test", displayName: "test",
    avatarUrl: null, profileUrl: null }, "admin", now);
  auth.createSession({ userId, tokenHash: createHmac("sha256", secret).update(token).digest("hex"),
    expiresAt: new Date(Date.now() + 60_000).toISOString() }, now);
} finally { db.close(); }

const hostname = "127.0.0.1";
const requests: string[] = [];
const provider = Bun.serve({ hostname, port: 0, fetch(request) {
  const path = new URL(request.url).pathname;
  requests.push(path);
  if (path !== "/v1/chat/completions") {
    return Response.json({ error: { message: "tools not supported" } }, { status: 400 });
  }
  const chunk = { id: "test", object: "chat.completion.chunk", created: 1, model: "fixture",
    choices: [{ index: 0, delta: { content: "你好" }, finish_reason: "stop" }] };
  return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
} });

const probe = Bun.serve({ hostname, port: 0, fetch: () => new Response() });
const port = String(probe.port);
await probe.stop(true);
const origin = `http://${hostname}:${port}`;
const server = Bun.spawn([process.execPath, "--no-env-file", "--no-install", "dist/index.js"], {
  cwd: resolve(root, "backend"), stdout: "inherit", stderr: "inherit",
  env: { NODE_ENV: "production", HOST: hostname, PORT: port, DATABASE_PATH: databasePath,
    SESSION_SECRET: secret, MODEL_CONFIG_ENCRYPTION_KEY: randomBytes(32).toString("hex") },
});
async function call(path: string, body?: unknown, method = body ? "POST" : "GET") {
  const response = await fetch(origin + path, { method, redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: { origin, "content-type": "application/json", ...(body ? { cookie: `${SESSION_COOKIE}=${token}` } : {}) },
    body: JSON.stringify(body) });
  const text = await response.text();
  assert(response.ok, `${path} HTTP ${response.status} ${text.slice(0, 200)}`);
  return text;
}

// fetch 会自动补上 Host。直接向发布程序发送不带 Host 的请求，覆盖 Bun 仅提供路径的情况。
async function checkMissingHost() {
  const socket = createConnection({ host: hostname, port: Number(port) });
  socket.setTimeout(5000, () => socket.destroy(new Error("缺少 Host 的请求超时")));
  try {
    socket.write("GET / HTTP/1.0\r\nConnection: close\r\n\r\n");
    let response = "";
    for await (const chunk of socket) response += chunk.toString();
    const [protocol, status] = response.split("\r\n", 1)[0]!.split(" ");
    assert(protocol === "HTTP/1.0" || protocol === "HTTP/1.1");
    assert.equal(status, "400");
  } finally {
    socket.destroy();
  }
}

try {
  for (let i = 0; i < 100; i++) {
    assert.equal(server.exitCode, null, "发布程序提前退出");
    if (await fetch(origin + "/api/health").then(r => r.ok, () => false)) break;
    await Bun.sleep(100);
  }
  await checkMissingHost();
  assert.equal(JSON.parse(await call("/api/health")).database, "ok");
  const home = await call("/");
  assert(home.includes('id="__HONOBLOG_STATE__"'));
  const scripts: string[] = [];
  new HTMLRewriter().on('script[type="module"][src]', {
    element(tag) {
      const src = tag.getAttribute("src");
      if (src) scripts.push(src);
    },
  }).transform(home);
  const script = scripts.find(path => path.startsWith("/assets/") && path.endsWith(".js") && path.length > "/assets/.js".length);
  assert(script && (await call(script)).length > 0, "首页缺少客户端入口");
  assert((await call("/admin/login")).includes('id="admin"'));

  await call("/api/admin/posts", { status: "published", post: {
    slug: "smoke", title: "发布测试", date: new Date().toISOString(), tags: [], categories: [],
    contentMarkdown: "```ts\nconst value = 1;\n```\n\n```math\nx^2\n```",
  } });
  const article = (await call("/posts/smoke")).split('<script id="__HONOBLOG_STATE__"')[0]!;
  assert(article.includes("--shiki-dark"));
  assert(article.includes("katex-display"));

  // 四种协议均须真正加载 SDK 并发出请求。用本地模拟服务验证流式成功及错误响应。
  for (const [protocol, path] of [
    ["openai", "/v1/chat/completions"], ["openai-responses", "/v1/responses"],
    ["anthropic", "/v1/messages"], ["gemini", "/v1beta/models/fixture:streamGenerateContent"],
  ] as const) {
    const baseUrl = provider.url.origin + (protocol === "gemini" ? "/v1beta" : "/v1");
    await call("/api/admin/model-config", { protocol, baseUrl, apiKey: "test-key", modelId: "fixture", reasoning: "auto" }, "PUT");
    const stream = await call("/api/chat", { messages: [{ role: "user", content: "你好" }] });
    assert.deepEqual(requests.splice(0), [path], `${protocol} 请求异常 ${stream}`);
    if (protocol === "openai") {
      assert(stream.includes('"text":"你好"'));
      assert(stream.includes('"type":"done"'));
    } else assert(stream.includes('"code":"TOOLS_UNSUPPORTED"'));
  }
} finally {
  server.kill("SIGTERM");
  await server.exited;
  await provider.stop(true);
}
if (process.platform === "linux") assert.equal(server.exitCode, 0, "服务收到 SIGTERM 后应正常退出");
console.log("发布包验证通过，已检查请求地址、SSR、静态资源、文章高亮与公式、四种 AI 协议。");
