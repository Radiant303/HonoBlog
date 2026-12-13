import { resolve } from "node:path";
import { createApp } from "./app";
import { createDatabase, PostRepository } from "./database";
import { HealthService } from "./services";
import { PostQueryService } from "./services/posts/query";

function readPort(): number {
  const value = process.env.PORT ?? "3000";
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  return port;
}

const database = createDatabase();
const migration = database.runMigrations();
const hostname = process.env.HOST ?? "127.0.0.1";
const port = readPort();
const frontendDist = resolve(process.env.FRONTEND_DIST ?? "../frontend/dist");
const app = createApp({
  healthService: new HealthService(database),
  postQueryService: new PostQueryService(new PostRepository(database)),
  frontendDist,
});

let server: ReturnType<typeof Bun.serve>;

try {
  server = Bun.serve({
    hostname,
    port,
    fetch: app.fetch,
  });
} catch (error) {
  database.close();
  throw error;
}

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

console.log(
  JSON.stringify({
    service: "honoblog-backend",
    url: `http://${hostname}:${server.port}`,
    database: database.databasePath,
    migrationVersion: migration.currentVersion,
    appliedMigrations: migration.applied,
    frontendDist,
  }),
);
