import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createApp, type SiteRenderer } from "./app";
import { createDatabase, PostRepository } from "./database";
import { SiteRepository } from "./database/site";
import { HealthService } from "./services";
import { PostQueryService } from "./services/posts/query";
import { SiteQueryService } from "./services/site";

function readPort(): number {
  const port = Number(process.env.PORT ?? "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer between 1 and 65535.");
  return port;
}

const database = createDatabase();
const migration = database.runMigrations();
const hostname = process.env.HOST ?? "127.0.0.1";
const port = readPort();
const frontendDist = resolve(process.env.FRONTEND_DIST ?? "../frontend/dist/client");
const serverModule = resolve(process.env.FRONTEND_SSR_MODULE ?? "../frontend/dist/server/entry-server.js");
const posts = new PostQueryService(new PostRepository(database));
const site = new SiteQueryService(new SiteRepository(database));
let renderSite: SiteRenderer | undefined;
try {
  const entry = await import(pathToFileURL(serverModule).href) as { renderSitePage: SiteRenderer };
  renderSite = entry.renderSitePage;
} catch (error) {
  console.warn(`[frontend] SSR module unavailable: ${error instanceof Error ? error.message : "unknown error"}`);
}
const app = createApp({ healthService: new HealthService(database), postQueryService: posts,
  siteQueryService: site, frontendDist, renderSite });
let server: ReturnType<typeof Bun.serve>;
try { server = Bun.serve({ hostname, port, fetch: app.fetch }); }
catch (error) { database.close(); throw error; }
let stopping = false;
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  console.log(`[backend] ${signal} received, shutting down.`);
  server.stop(true);
  database.close();
}
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
console.log(JSON.stringify({ service: "honoblog-backend", url: `http://${hostname}:${server.port}`,
  database: database.databasePath, migrationVersion: migration.currentVersion,
  appliedMigrations: migration.applied, frontendDist, ssr: Boolean(renderSite) }));
