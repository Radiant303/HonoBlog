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
      database.exec("SELECT 1;");
    },
  },
  {
    version: 2,
    name: "posts_and_taxonomies",
    up: (database) => {
      database.exec(`
        CREATE TABLE posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          summary TEXT,
          cover TEXT,
          content_markdown TEXT NOT NULL,
          content_text TEXT NOT NULL,
          content_html TEXT NOT NULL,
          word_count INTEGER NOT NULL CHECK (word_count >= 0),
          reading_minutes INTEGER NOT NULL CHECK (reading_minutes >= 0),
          status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
          date TEXT NOT NULL,
          lastMod TEXT,
          sticky INTEGER NOT NULL DEFAULT 0,
          comments INTEGER NOT NULL DEFAULT 1 CHECK (comments IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
        ) STRICT;

        CREATE TABLE tags (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;

        CREATE TABLE categories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;

        CREATE TABLE posts_tags (
          post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (post_id, tag_id)
        ) STRICT;

        CREATE TABLE posts_categories (
          post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
          category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
          PRIMARY KEY (post_id, category_id)
        ) STRICT;

        CREATE INDEX idx_posts_public_latest
          ON posts (date DESC, id DESC)
          WHERE status = 'published' AND deleted_at IS NULL;
        CREATE INDEX idx_posts_public_home
          ON posts (sticky DESC, date DESC, id DESC)
          WHERE status = 'published' AND deleted_at IS NULL;
        CREATE INDEX idx_posts_tags_tag_post ON posts_tags (tag_id, post_id);
        CREATE INDEX idx_posts_categories_category_post
          ON posts_categories (category_id, post_id);
      `);
    },
  },
  {
    version: 3,
    name: "public_site_content",
    up: (database) => {
      database.exec(`
        CREATE TABLE pages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          description TEXT,
          comments INTEGER NOT NULL DEFAULT 0 CHECK (comments IN (0, 1)),
          content_markdown TEXT NOT NULL,
          content_html TEXT NOT NULL,
          content_text TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;

        CREATE TABLE projects (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          description TEXT,
          link TEXT NOT NULL UNIQUE,
          image TEXT,
          visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT
        ) STRICT;

        CREATE TABLE friends (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          description TEXT,
          link TEXT NOT NULL UNIQUE,
          avatar TEXT,
          visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT
        ) STRICT;

        CREATE TABLE public_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;

        CREATE INDEX idx_projects_public ON projects (sort_order DESC, id DESC)
          WHERE visible = 1 AND deleted_at IS NULL;
        CREATE INDEX idx_friends_public ON friends (sort_order DESC, id DESC)
          WHERE visible = 1 AND deleted_at IS NULL;
      `);
    },
  },
  {
    version: 4,
    name: "identity_sessions_and_model_config",
    up: (database) => {
      database.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          github_user_id TEXT NOT NULL UNIQUE,
          role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
          login TEXT NOT NULL,
          display_name TEXT NOT NULL,
          avatar_url TEXT,
          profile_url TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          last_login_at TEXT NOT NULL
        ) STRICT;
        CREATE UNIQUE INDEX users_single_admin ON users(role) WHERE role = 'admin';

        CREATE TABLE sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        ) STRICT;
        CREATE INDEX idx_sessions_user ON sessions(user_id);
        CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

        CREATE TABLE oauth_states (
          token_hash TEXT PRIMARY KEY,
          browser_hash TEXT NOT NULL,
          return_to TEXT NOT NULL,
          setup_authorized INTEGER NOT NULL CHECK (setup_authorized IN (0, 1)),
          expires_at TEXT NOT NULL,
          consumed_at TEXT,
          created_at TEXT NOT NULL
        ) STRICT;
        CREATE INDEX idx_oauth_states_expiry ON oauth_states(expires_at);

        CREATE TABLE model_config (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          protocol TEXT NOT NULL CHECK (protocol IN ('openai', 'openai-responses', 'anthropic', 'gemini')),
          base_url TEXT NOT NULL,
          model_id TEXT NOT NULL,
          reasoning TEXT NOT NULL CHECK (reasoning IN ('auto', 'low', 'medium', 'high')),
          context_length INTEGER NOT NULL CHECK (context_length > 0),
          api_key_encrypted TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;

        CREATE TABLE audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          target TEXT,
          metadata_json TEXT,
          created_at TEXT NOT NULL
        ) STRICT;
        CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC, id DESC);
      `);
    },
  },
  {
    version: 5,
    name: "chat_usage",
    up(database) {
      database.exec(`
        CREATE TABLE chat_usage (
          request_id TEXT PRIMARY KEY,
          model_id TEXT NOT NULL,
          elapsed_ms INTEGER NOT NULL,
          model_calls INTEGER NOT NULL,
          tool_calls INTEGER NOT NULL,
          usage_json TEXT NOT NULL,
          tools_json TEXT NOT NULL,
          status TEXT NOT NULL,
          error_code TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        ) STRICT;
        CREATE INDEX idx_chat_usage_created ON chat_usage(created_at DESC);
      `);
    },
  },
  {
    version: 6,
    name: "comments_and_likes",
    up(database) {
      database.exec(`
        CREATE TABLE comments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          page_id TEXT NOT NULL,
          parent_id INTEGER,
          user_id INTEGER REFERENCES users(id),
          content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 10000),
          status TEXT NOT NULL CHECK(status IN ('pending','approved','spam','deleted')),
          version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          reviewed_at TEXT, reviewed_by INTEGER REFERENCES users(id), deleted_at TEXT,
          UNIQUE(page_id, id),
          FOREIGN KEY(page_id, parent_id) REFERENCES comments(page_id, id)
        ) STRICT;
        CREATE INDEX idx_comments_parent ON comments(parent_id, status, page_id);
        CREATE INDEX idx_comments_review ON comments(status, created_at DESC, id DESC);
        CREATE TABLE comment_likes (
          comment_id INTEGER NOT NULL REFERENCES comments(id),
          actor_key TEXT NOT NULL, created_at TEXT NOT NULL,
          PRIMARY KEY(comment_id, actor_key)
        ) STRICT;
        CREATE INDEX idx_likes_actor ON comment_likes(actor_key);
      `);
    },
  },
  {
    version: 7,
    name: "site_content_versions",
    up(database) {
      for (const table of ['friends','projects','pages','public_settings']) {
        database.exec(`ALTER TABLE ${table} ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK(version>0);`);
      }
    },
  },
  {
    version: 8,
    name: 'public_page_views',
    up(database) {
      database.exec(`
        CREATE TABLE page_views (
          event_id TEXT PRIMARY KEY NOT NULL,
          visitor_key TEXT NOT NULL,
          page_key TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('post','about','other')),
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_views_time ON page_views(created_at,visitor_key,kind);
      `);
    },
  },
  {
    version: 9,
    name: 'github_oauth_config',
    up(database) {
      database.exec(`
        CREATE TABLE oauth_config (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          client_id TEXT NOT NULL,
          client_secret_encrypted TEXT NOT NULL,
          callback_url TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;
      `);
    },
  },
  {
    version: 10,
    name: "comment_and_post_ips",
    up(database) {
      database.exec(`
        ALTER TABLE comments ADD COLUMN submit_ip TEXT;
        ALTER TABLE posts ADD COLUMN last_edit_ip TEXT;
      `);
    },
  },
  {
    version: 11,
    name: "one_time_admin_setup",
    up(database) {
      database.exec(`
        CREATE TABLE admin_setup (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          verifier TEXT NOT NULL CHECK (length(verifier) = 64)
        ) STRICT;
      `);
    },
  },
  {
    version: 12,
    name: "model_max_output_tokens",
    up(database) {
      database.exec(`
        ALTER TABLE model_config ADD COLUMN max_output_tokens INTEGER NOT NULL
          DEFAULT 32768 CHECK (max_output_tokens > 0);
      `);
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
