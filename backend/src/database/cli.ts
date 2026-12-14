import { createDatabase } from "./index";

const command = process.argv[2];

if (command !== "migrate" && command !== "check") {
  console.error("Usage: bun src/database/cli.ts <migrate|check>");
  process.exit(1);
}

const database = createDatabase();

try {
  const migration = database.runMigrations();
  const check = database.check();
  console.log(
    JSON.stringify(
      {
        command,
        database: database.databasePath === ":memory:" ? "memory" : "file",
        migration,
        check,
      },
      null,
      2,
    ),
  );

  if (!check.ok) {
    throw new Error("Database check failed.");
  }
} finally {
  database.close();
}
