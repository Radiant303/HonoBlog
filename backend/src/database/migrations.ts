import type { Database } from "bun:sqlite";

interface Migration {
  version: number;
  name: string;
  up: (database: Database) => void;
}

const migrations: Migration[] = [
  {
    version: 1,
    name: "initial_baseline",
    up: (database) => {
      // 第一阶段只建立迁移基线，不提前创建业务表。
      database.exec("SELECT 1;");
    },
  },
];

export const latestMigrationVersion = migrations.at(-1)?.version ?? 0;

export interface MigrationResult {
  currentVersion: number;
  applied: number[];
}

export interface DatabaseCheckResult {
  ok: boolean;
  foreignKeys: boolean;
  integrity: boolean;
  migrationVersion: number;
  latestMigrationVersion: number;
}

function ensureMigrationTable(database: Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY CHECK (version > 0),
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ) STRICT;
  `);
}

export function getMigrationVersion(database: Database): number {
  ensureMigrationTable(database);
  const row = database
    .query("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations;")
    .get() as { version: number };
  return row.version;
}

export function migrateDatabase(database: Database): MigrationResult {
  ensureMigrationTable(database);
  const currentVersion = getMigrationVersion(database);

  if (currentVersion > latestMigrationVersion) {
    throw new Error(
      `Database migration ${currentVersion} is newer than supported version ${latestMigrationVersion}.`,
    );
  }

  const applied: number[] = [];

  for (const migration of migrations) {
    const existing = database
      .query("SELECT version FROM schema_migrations WHERE version = ?;")
      .get(migration.version);

    if (existing) continue;

    let didApply = false;
    const apply = database.transaction(() => {
      const appliedInTransaction = database
        .query("SELECT version FROM schema_migrations WHERE version = ?;")
        .get(migration.version);
      if (appliedInTransaction) return;

      migration.up(database);
      database
        .query("INSERT INTO schema_migrations (version, name) VALUES (?, ?);")
        .run(migration.version, migration.name);
      didApply = true;
    });

    apply.immediate();
    if (didApply) applied.push(migration.version);
  }

  return { currentVersion: getMigrationVersion(database), applied };
}

export function checkDatabase(database: Database): DatabaseCheckResult {
  const integrityRow = database.query("PRAGMA quick_check;").get() as {
    quick_check: string;
  };
  const foreignKeyRow = database.query("PRAGMA foreign_keys;").get() as {
    foreign_keys: number;
  };
  const foreignKeyViolations = database.query("PRAGMA foreign_key_check;").all();
  const migrationVersion = getMigrationVersion(database);
  const foreignKeys = foreignKeyRow.foreign_keys === 1;
  const integrity = integrityRow.quick_check === "ok" && foreignKeyViolations.length === 0;

  return {
    ok: foreignKeys && integrity && migrationVersion === latestMigrationVersion,
    foreignKeys,
    integrity,
    migrationVersion,
    latestMigrationVersion,
  };
}
