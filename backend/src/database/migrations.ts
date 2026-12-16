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
  {
    version: 13,
    name: "chat_usage_identity",
    up(database) {
      database.exec(`
        ALTER TABLE chat_usage ADD COLUMN visitor_key TEXT;
        ALTER TABLE chat_usage ADD COLUMN user_id INTEGER REFERENCES users(id);
        CREATE INDEX idx_chat_usage_guest_time ON chat_usage(visitor_key, created_at) WHERE user_id IS NULL;
        CREATE INDEX idx_chat_usage_user_time ON chat_usage(user_id, created_at) WHERE user_id IS NOT NULL;
      `);
    },
  },
  {
    version: 14,
    name: "post_trash",
    up(database) {
      // SQLite 无法直接删除列级 UNIQUE。重建表时保留文章编号和两张关联表。
      database.exec(`
        ALTER TABLE posts RENAME TO old_posts;
        CREATE TABLE posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL COLLATE NOCASE,
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          summary TEXT, cover TEXT, content_markdown TEXT NOT NULL, content_text TEXT NOT NULL,
          content_html TEXT NOT NULL, word_count INTEGER NOT NULL CHECK (word_count >= 0),
          reading_minutes INTEGER NOT NULL CHECK (reading_minutes >= 0),
          status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
          date TEXT NOT NULL, lastMod TEXT, sticky INTEGER NOT NULL DEFAULT 0,
          comments INTEGER NOT NULL DEFAULT 1 CHECK (comments IN (0, 1)),
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
          version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0), last_edit_ip TEXT
        ) STRICT;
        INSERT INTO posts SELECT * FROM old_posts;
        UPDATE sqlite_sequence SET seq = MAX(seq, (SELECT seq FROM sqlite_sequence WHERE name='old_posts'))
          WHERE name='posts' AND EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='old_posts');
        ALTER TABLE posts_tags RENAME TO old_posts_tags;
        ALTER TABLE posts_categories RENAME TO old_posts_categories;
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
        INSERT INTO posts_tags SELECT * FROM old_posts_tags;
        INSERT INTO posts_categories SELECT * FROM old_posts_categories;
        DROP TABLE old_posts_tags;
        DROP TABLE old_posts_categories;
        DROP TABLE old_posts;
        CREATE UNIQUE INDEX idx_posts_active_slug ON posts(slug) WHERE deleted_at IS NULL;
        CREATE INDEX idx_posts_trash ON posts(deleted_at DESC, id DESC) WHERE deleted_at IS NOT NULL;
        CREATE INDEX idx_posts_public_latest ON posts(date DESC,id DESC) WHERE status='published' AND deleted_at IS NULL;
        CREATE INDEX idx_posts_public_home ON posts(sticky DESC,date DESC,id DESC) WHERE status='published' AND deleted_at IS NULL;
        CREATE INDEX idx_posts_tags_tag_post ON posts_tags(tag_id,post_id);
        CREATE INDEX idx_posts_categories_category_post ON posts_categories(category_id,post_id);
      `);
    },
  },
  {
    version: 15,
    name: "comment_pages",
    up(database) {
      database.exec(`
        CREATE TABLE comment_pages (
          id TEXT PRIMARY KEY,
          post_id INTEGER UNIQUE REFERENCES posts(id) ON DELETE CASCADE,
          page_id INTEGER UNIQUE REFERENCES pages(id) ON DELETE CASCADE,
          CHECK ((post_id IS NOT NULL AND page_id IS NULL AND id='post:'||post_id)
              OR (page_id IS NOT NULL AND post_id IS NULL AND id='page:'||page_id)
              OR (post_id IS NULL AND page_id IS NULL AND id='friends'))
        ) STRICT;
        INSERT INTO comment_pages(id,post_id) SELECT 'post:'||id,id FROM posts;
        INSERT INTO comment_pages(id,page_id) SELECT 'page:'||id,id FROM pages;
        INSERT INTO comment_pages(id) VALUES ('friends');
        CREATE TRIGGER posts_comment_page AFTER INSERT ON posts BEGIN
          INSERT INTO comment_pages(id,post_id) VALUES ('post:'||new.id,new.id);
        END;
        CREATE TRIGGER pages_comment_page AFTER INSERT ON pages BEGIN
          INSERT INTO comment_pages(id,page_id) VALUES ('page:'||new.id,new.id);
        END;

        ALTER TABLE comments RENAME TO old_comments;
        ALTER TABLE comment_likes RENAME TO old_comment_likes;
        CREATE TABLE comments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          page_id TEXT NOT NULL REFERENCES comment_pages(id) ON DELETE CASCADE,
          parent_id INTEGER, user_id INTEGER REFERENCES users(id),
          content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 10000),
          status TEXT NOT NULL CHECK(status IN ('pending','approved','spam','deleted')),
          version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
          created_at TEXT NOT NULL, reviewed_at TEXT, reviewed_by INTEGER REFERENCES users(id),
          deleted_at TEXT, submit_ip TEXT,
          UNIQUE(page_id, id),
          FOREIGN KEY(page_id, parent_id) REFERENCES comments(page_id, id)
        ) STRICT;
        INSERT INTO comments SELECT * FROM old_comments;
        UPDATE sqlite_sequence SET seq = MAX(seq, (SELECT seq FROM sqlite_sequence WHERE name='old_comments'))
          WHERE name='comments' AND EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='old_comments');
        CREATE TABLE comment_likes (
          comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
          actor_key TEXT NOT NULL, created_at TEXT NOT NULL,
          PRIMARY KEY(comment_id, actor_key)
        ) STRICT;
        INSERT INTO comment_likes SELECT * FROM old_comment_likes;
        DROP TABLE old_comment_likes;
        DROP TABLE old_comments;
        CREATE INDEX idx_comments_parent ON comments(parent_id,status,page_id);
        CREATE INDEX idx_comments_review ON comments(status,created_at DESC,id DESC);
        CREATE INDEX idx_likes_actor ON comment_likes(actor_key);
      `);
    },
  },
  {
    version: 16,
    name: "post_full_text",
    up(database) {
      // 与 SQLite lower() 的字面搜索保持一致。外部内容视图避免重复存储正文。
      database.exec(`
        CREATE VIEW post_search_content AS
          SELECT id, lower(title) title, lower(summary) summary, lower(content_text) content FROM posts;
        CREATE VIRTUAL TABLE posts_fts USING fts5(title, summary, content,
          content='post_search_content', content_rowid='id', tokenize='trigram case_sensitive 1');
        INSERT INTO posts_fts(posts_fts) VALUES ('rebuild');
        CREATE TRIGGER posts_fts_insert AFTER INSERT ON posts BEGIN
          INSERT INTO posts_fts(rowid,title,summary,content)
            VALUES (new.id,lower(new.title),lower(new.summary),lower(new.content_text));
        END;
        CREATE TRIGGER posts_fts_delete AFTER DELETE ON posts BEGIN
          INSERT INTO posts_fts(posts_fts,rowid,title,summary,content)
            VALUES ('delete',old.id,lower(old.title),lower(old.summary),lower(old.content_text));
        END;
        CREATE TRIGGER posts_fts_update AFTER UPDATE OF title,summary,content_text ON posts BEGIN
          INSERT INTO posts_fts(posts_fts,rowid,title,summary,content)
            VALUES ('delete',old.id,lower(old.title),lower(old.summary),lower(old.content_text));
          INSERT INTO posts_fts(rowid,title,summary,content)
            VALUES (new.id,lower(new.title),lower(new.summary),lower(new.content_text));
        END;
      `);
    },
  },
  {
    version: 17,
    name: "log_retention",
    up(database) {
      database.exec(`
        CREATE TABLE log_retention (
          id INTEGER PRIMARY KEY CHECK (id=1),
          views_days INTEGER NOT NULL CHECK (views_days BETWEEN 0 AND 3650),
          audit_days INTEGER NOT NULL CHECK (audit_days BETWEEN 0 AND 3650),
          chat_days INTEGER NOT NULL CHECK (chat_days BETWEEN 0 AND 3650)
        ) STRICT;
        INSERT INTO log_retention VALUES (1,400,365,90);
      `);
    },
  },
  {
    version: 18,
    name: "chat_usage_request_metadata",
    up(database) {
      database.exec(`
        ALTER TABLE chat_usage ADD COLUMN client_ip TEXT;
        ALTER TABLE chat_usage ADD COLUMN protocol TEXT
          CHECK (protocol IN ('openai', 'openai-responses', 'anthropic', 'gemini'));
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

export function migrateDatabase(database: Database, throughVersion = latestMigrationVersion): MigrationResult {
  ensureMigrationTable(database);
  const currentVersion = getMigrationVersion(database);

  if (currentVersion > latestMigrationVersion) {
    throw new Error(
      `Database migration ${currentVersion} is newer than supported version ${latestMigrationVersion}.`,
    );
  }

  const applied: number[] = [];

  for (const migration of migrations) {
    if (migration.version > throughVersion) break;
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
