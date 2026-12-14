import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "../src/app";
import {
  AppError,
  type ApiErrorResponse,
  type HealthResponse,
} from "../src/common/common";
import {
  createDatabase,
  latestMigrationVersion,
  resolveDatabasePath,
  type AppDatabase,
} from "../src/database";
import { HealthService } from "../src/services";

const temporaryDirectories: string[] = [];
const openDatabases: AppDatabase[] = [];

function createIsolatedDatabase(): AppDatabase {
  const directory = mkdtempSync(join(process.cwd(), "data", ".test-"));
  temporaryDirectories.push(directory);
  const database = createDatabase({ path: join(directory, "test.sqlite") });
  openDatabases.push(database);
  expect(database.databasePath).not.toBe(resolveDatabasePath("./data/honoblog.sqlite"));
  return database;
}

afterEach(() => {
  for (const database of openDatabases.splice(0)) database.close();
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("SQLite migrations", () => {
  test("migrates an empty database once and survives a second startup", () => {
    const database = createIsolatedDatabase();
    const first = database.runMigrations();

    expect(first.currentVersion).toBe(latestMigrationVersion);
    expect(first.applied).toEqual(Array.from({ length: latestMigrationVersion }, (_, i) => i + 1));
    expect(database.check()).toEqual({
      ok: true,
      foreignKeys: true,
      integrity: true,
      migrationVersion: latestMigrationVersion,
      latestMigrationVersion,
    });

    const databasePath = database.databasePath;
    database.close();
    const reopened = createDatabase({ path: databasePath });
    openDatabases.push(reopened);
    const second = reopened.runMigrations();

    expect(second).toEqual({ currentVersion: latestMigrationVersion, applied: [] });
    const count = reopened.check();
    expect(count.ok).toBe(true);
  });

  test("test databases are isolated from the development database", () => {
    const developmentPath = resolveDatabasePath("./data/honoblog.sqlite");
    const developmentBefore = existsSync(developmentPath) ? readFileSync(developmentPath) : null;
    const database = createIsolatedDatabase();
    database.runMigrations();
    database.close();

    const developmentAfter = existsSync(developmentPath) ? readFileSync(developmentPath) : null;
    expect(database.databasePath).toContain(join("data", ".test-"));
    expect(developmentAfter === null).toBe(developmentBefore === null);
    if (developmentBefore && developmentAfter) {
      expect(developmentAfter.equals(developmentBefore)).toBe(true);
    }
  });
});

describe("Hono application", () => {
  test("health checks return database status and a request identifier", async () => {
    const database = createIsolatedDatabase();
    database.runMigrations();
    const app = createApp({ healthService: new HealthService(database) });

    const response = await app.request("/api/health");
    const body = (await response.json()) as HealthResponse;

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBeString();
    expect(body).toEqual({
      status: "ok",
      database: "ok",
      migrationVersion: latestMigrationVersion,
      requestId: response.headers.get("x-request-id")!,
    });
  });

  test("unknown APIs return the unified 404 payload", async () => {
    const database = createIsolatedDatabase();
    const app = createApp({ healthService: new HealthService(database) });

    const response = await app.request("/api/not-a-route");
    const body = (await response.json()) as ApiErrorResponse;

    expect(response.status).toBe(404);
    expect(body).toEqual({
      code: "NOT_FOUND",
      message: "请求的资源不存在。",
      requestId: response.headers.get("x-request-id")!,
    });
  });

  test("application and unexpected errors never expose internal details", async () => {
    const database = createIsolatedDatabase();
    const applicationService = new HealthService(database);
    applicationService.check = () => {
      throw new AppError("BAD_INPUT", "输入无效。", 400);
    };
    const app = createApp({ healthService: applicationService });

    const appErrorResponse = await app.request("/api/health");
    expect(appErrorResponse.status).toBe(400);
    expect(await appErrorResponse.json()).toEqual({
      code: "BAD_INPUT",
      message: "输入无效。",
      requestId: appErrorResponse.headers.get("x-request-id")!,
      retryable: false,
    });

    const unexpectedService = new HealthService(database);
    unexpectedService.check = () => {
      throw new Error("private database details");
    };
    const unexpectedApp = createApp({ healthService: unexpectedService });
    const unexpectedResponse = await unexpectedApp.request("/api/health");
    expect(unexpectedResponse.status).toBe(500);
    const unexpectedBody = (await unexpectedResponse.json()) as ApiErrorResponse;
    expect(unexpectedBody.code).toBe("INTERNAL_ERROR");
    expect(unexpectedBody.requestId).toBe(unexpectedResponse.headers.get("x-request-id")!);
    expect(JSON.stringify(unexpectedBody)).not.toContain("private database details");
  });

  test("a closed database produces a retryable 503 health response", async () => {
    const database = createIsolatedDatabase();
    const app = createApp({ healthService: new HealthService(database) });
    database.close();

    const response = await app.request("/api/health");
    const body = (await response.json()) as ApiErrorResponse;

    expect(response.status).toBe(503);
    expect(body.code).toBe("DATABASE_UNAVAILABLE");
    expect(body.retryable).toBe(true);
  });
});
