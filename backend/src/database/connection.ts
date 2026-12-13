import { Database, type SQLQueryBindings, type Statement } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  checkDatabase,
  getMigrationVersion,
  migrateDatabase,
  type DatabaseCheckResult,
  type MigrationResult,
} from "./migrations";

export interface CreateDatabaseOptions {
  path?: string;
}

export function resolveDatabasePath(configuredPath?: string): string {
  const path = configuredPath ?? process.env.DATABASE_PATH ?? "./data/honoblog.sqlite";
  return path === ":memory:" ? path : resolve(path);
}

export class AppDatabase {
  private closed = false;

  constructor(
    public readonly databasePath: string,
    private readonly connection: Database,
  ) {}

  runMigrations(): MigrationResult {
    return migrateDatabase(this.connection);
  }

  query<Row>(sql: string): Statement<Row, SQLQueryBindings[]> {
    return this.connection.query<Row, SQLQueryBindings[]>(sql);
  }

  transaction<Result>(operation: () => Result): Result {
    return this.connection.transaction(operation).immediate();
  }

  healthCheck(): void {
    this.connection.query("SELECT 1;").get();
  }

  getMigrationVersion(): number {
    return getMigrationVersion(this.connection);
  }

  check(): DatabaseCheckResult {
    return checkDatabase(this.connection);
  }

  close(): void {
    if (this.closed) return;
    this.connection.close();
    this.closed = true;
  }
}

export function createDatabase(options: CreateDatabaseOptions = {}): AppDatabase {
  const databasePath = resolveDatabasePath(options.path);
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const connection = new Database(databasePath, { create: true, strict: true });
  connection.exec("PRAGMA foreign_keys = ON;");
  connection.exec("PRAGMA busy_timeout = 5000;");
  if (databasePath !== ":memory:") {
    connection.exec("PRAGMA journal_mode = WAL;");
  }

  return new AppDatabase(databasePath, connection);
}
