import { mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createApp, type SiteRenderer } from "../src/app";
import { createDatabase, PostRepository } from "../src/database";
import { SiteRepository } from "../src/database/site";
import { HealthService } from "../src/services";
import { PostQueryService } from "../src/services/posts/query";
import { PostWriteService } from "../src/services/posts/write";
import { SiteImportService, SiteQueryService } from "../src/services/site";
import { seedSiteSamples } from "./site-fixtures";

const directory = mkdtempSync(join(process.cwd(), "data", ".demo-site-"));
const database = createDatabase({ path: join(directory, "site.sqlite") });
database.runMigrations();
const repository = new PostRepository(database);
const posts = new PostQueryService(repository);
const siteRepository = new SiteRepository(database);
const site = new SiteQueryService(siteRepository);
await seedSiteSamples(new PostWriteService(database, repository), new SiteImportService(database, siteRepository));

const frontendDist = resolve("../frontend/dist/client");
const serverModule = resolve("../frontend/dist/server/entry-server.js");
const entry = await import(pathToFileURL(serverModule).href) as { renderSitePage: SiteRenderer };
const app = createApp({
  healthService: new HealthService(database),
  postQueryService: posts,
  siteQueryService: site,
  frontendDist,
  renderSite: entry.renderSitePage,
});
const port = Number(process.env.PORT ?? "7100");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer between 1 and 65535.");
let server: ReturnType<typeof Bun.serve>;
try {
  const noScript = process.env.NO_SCRIPT === "1";
  server = Bun.serve({ hostname: "127.0.0.1", port, fetch: async (request) => {
    const response = await app.fetch(request);
    if (!noScript || !response.headers.get("content-type")?.includes("text/html")) return response;
    const headers = new Headers(response.headers);
    headers.set("content-security-policy", "script-src 'none'");
    return new Response(response.body, { status: response.status, headers });
  } });
} catch (error) {
  database.close();
  rmSync(directory, { recursive: true, force: true });
  throw error;
}
let stopping = false;
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  server.stop(true);
  database.close();
  rmSync(directory, { recursive: true, force: true });
  console.log(JSON.stringify({ signal, isolatedDataRemoved: true }));
}
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
console.log(JSON.stringify({
  service: "honoblog-isolated-site-demo",
  url: `http://127.0.0.1:${server.port}`,
  isolated: true,
  database: database.databasePath,
  ssr: true,
}));
