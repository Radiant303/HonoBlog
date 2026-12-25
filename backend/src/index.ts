import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createApp, type SiteRenderer } from "./app";
import { createDatabase, PostRepository } from "./database";
import { SiteRepository } from "./database/site";
import { HealthService } from "./services";
import { createOperations } from "./services/operations";
import { PostQueryService } from "./services/posts/query";
import { SiteQueryService } from "./services/site";
import { AuthService } from "./services/auth";
import type { AuthEnv } from "./common/auth";
import { AdminPostService } from "./services/posts/admin";
import { ModelConfigService } from "./services/models";
import { ChatRepository } from "./database/chat";
import { PostTools } from "./services/agents";
import { ChatService } from "./services/agents/chat";

function readPort(): number {
  const port = Number(process.env.PORT ?? "15565");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer between 1 and 65535.");
  return port;
}

const database = createDatabase();
const migration = database.runMigrations();
const hostname = process.env.HOST ?? "127.0.0.1";
const port = readPort();
const frontendDist = resolve(process.env.FRONTEND_DIST ?? "../frontend/dist/client");
const serverModule = resolve(process.env.FRONTEND_SSR_MODULE ?? "../frontend/dist/server/entry-server.js");
const repository = new PostRepository(database);
const posts = new PostQueryService(repository);
const models = new ModelConfigService(database, { encryptionKey: process.env.MODEL_CONFIG_ENCRYPTION_KEY });
const usage = new ChatRepository(database);
const chat = new ChatService({ posts: new PostTools(posts), reference: slug => repository.publicReference(slug),
  loadModel: () => models.forInference(), usage });
const site = new SiteQueryService(new SiteRepository(database));
const auth = new AuthService(database, { env: process.env as AuthEnv });
delete process.env.ADMIN_PASSWORD_MD5;
let renderSite: SiteRenderer | undefined;
try {
  const entry = await import(pathToFileURL(serverModule).href) as { renderSitePage: SiteRenderer };
  renderSite = entry.renderSitePage;
} catch {
  console.warn("[frontend] SSR module unavailable.");
}
const adminHtmlPath = resolve(frontendDist, "admin.html");
const operations = createOperations(database, { loginAvailable: () => auth.configured() });
const app = createApp({ healthService: new HealthService(database), postQueryService: posts,
  siteQueryService: site, frontendDist, renderSite, operations,
  authService: auth,
  adminPostService: new AdminPostService(database, repository),
  modelConfigService: models, chatService: chat,
  adminHtml: existsSync(adminHtmlPath) ? readFileSync(adminHtmlPath, "utf8") : undefined });
let server: ReturnType<typeof Bun.serve>;
try {
  server = Bun.serve({ hostname, port, fetch(request, listener) {
    // 缺少有效的 Host 时，Bun 可能只提供路径。SSR 和同源校验都需要完整的请求地址。
    const url = URL.parse(request.url);
    if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
      return new Response("Bad Request", { status: 400 });
    }
    if (url.pathname === "/api/chat" || url.pathname === "/api/admin/data/import") {
      listener.timeout(request, 90);
    }
    return app.fetch(request, { reader: listener.requestIP(request)?.address });
  } });
}
catch (error) { database.close(); throw error; }
const stopCleanup = operations.logs.schedule();
let stopping = false;
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  stopCleanup();
  console.log(`[backend] ${signal} received, shutting down.`);
  server.stop(true);
  database.close();
}
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
console.log(JSON.stringify({ service: "honoblog-backend", url: `http://${hostname}:${server.port}`,
  migrationVersion: migration.currentVersion, appliedMigrations: migration.applied, ssr: Boolean(renderSite) }));
