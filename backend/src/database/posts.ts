import type { SQLQueryBindings } from "bun:sqlite";
import { AppError } from "../common/common";
import type {
  AdminPostFilters,
  PostListQuery,
  PostRecord,
  PostSearchQuery,
  PostSort,
  PostStatus,
  TaxonomyListQuery,
  TaxonomyRecord,
} from "../common/posts";
import { asciiLower } from "../utils/text";
import type { AppDatabase } from "./connection";

export const PUBLIC_POST_CONDITION = "p.status = 'published' AND p.deleted_at IS NULL";

export function postTextFilter(text: string, scope: PostSearchQuery["scope"]) {
  // `trigram` 分词至少需要 3 个码点。引号转义后按字面搜索，运算符也当普通字符。
  if (Array.from(text).length >= 3 && !text.includes("\0")) {
    const literal = '"' + asciiLower(text).replaceAll('"', '""') + '"';
    return { sql: "p.id IN (SELECT rowid FROM posts_fts WHERE posts_fts MATCH ?)",
      params: [scope === "all" ? literal : `${scope} : ${literal}`] };
  }
  const columns = { title: "title", summary: "summary", content: "content_text" };
  const fields = scope === "all" ? Object.values(columns) : [columns[scope]];
  return { sql: "(" + fields.map(field => `instr(lower(p.${field}), lower(?)) > 0`).join(" OR ") + ")",
    params: fields.map(() => text) };
}

export type TaxonomyKind = "tags" | "categories";

interface PostRow {
  id: number;
  slug: string;
  title: string;
  summary: string | null;
  cover: string | null;
  content_markdown: string;
  content_text: string;
  content_html: string;
  word_count: number;
  reading_minutes: number;
  status: PostStatus;
  date: string;
  lastMod: string | null;
  sticky: number;
  comments: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
}

export interface PostPersistence {
  slug: string;
  title: string;
  summary: string | null;
  cover: string | null;
  contentMarkdown: string;
  contentText: string;
  contentHtml: string;
  wordCount: number;
  readingMinutes: number;
  status: PostStatus;
  date: string;
  lastMod: string | null;
  sticky: number;
  comments: boolean;
  updatedAt: string;
  version: number;
}

export interface TaxonomyPersistence {
  name: string;
  slug: string;
}

interface TaxonomyRow extends TaxonomyRecord {
  post_id?: number;
}

export interface TaxonomyQueryItem extends TaxonomyRecord {
  postCount: number;
}

const taxonomyConfig = {
  tags: {
    junction: "posts_tags",
    foreignKey: "tag_id",
    label: "标签",
  },
  categories: {
    junction: "posts_categories",
    foreignKey: "category_id",
    label: "分类",
  },
} as const;

function mapPost(row: PostRow): Omit<PostRecord, "tags" | "categories"> {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    cover: row.cover,
    contentMarkdown: row.content_markdown,
    contentText: row.content_text,
    contentHtml: row.content_html,
    wordCount: row.word_count,
    readingMinutes: row.reading_minutes,
    status: row.status,
    date: row.date,
    lastMod: row.lastMod,
    sticky: row.sticky,
    comments: row.comments === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    version: row.version,
  };
}

function orderBy(sort: PostSort): string {
  return sort === "home"
    ? "p.sticky DESC, p.date DESC, p.id DESC"
    : "p.date DESC, p.id DESC";
}

export class PostRepository {
  constructor(private readonly database: AppDatabase) {}

  private attachTaxonomies(rows: PostRow[]): PostRecord[] {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const placeholders = ids.map(() => "?").join(", ");

    const tagRows = this.database
      .query<TaxonomyRow>(
        `SELECT pt.post_id, t.id, t.name, t.slug
         FROM posts_tags pt JOIN tags t ON t.id = pt.tag_id
         WHERE pt.post_id IN (${placeholders}) ORDER BY t.slug ASC;`,
      )
      .all(...ids);
    const categoryRows = this.database
      .query<TaxonomyRow>(
        `SELECT pc.post_id, c.id, c.name, c.slug
         FROM posts_categories pc JOIN categories c ON c.id = pc.category_id
         WHERE pc.post_id IN (${placeholders}) ORDER BY c.slug ASC;`,
      )
      .all(...ids);

    return rows.map((row) => ({
      ...mapPost(row),
      tags: tagRows
        .filter((tag) => tag.post_id === row.id)
        .map(({ id, name, slug }) => ({ id, name, slug })),
      categories: categoryRows
        .filter((category) => category.post_id === row.id)
        .map(({ id, name, slug }) => ({ id, name, slug })),
    }));
  }

  private buildAdminListFilter(filters: AdminPostFilters): {
    where: string;
    params: SQLQueryBindings[];
    timeColumn: string;
  } {
    const conditions = [filters.trash ? "p.deleted_at IS NOT NULL" : "p.deleted_at IS NULL"];
    const params: SQLQueryBindings[] = [];
    for (const field of ["title", "content"] as const) {
      const value = filters[field];
      if (!value) continue;
      const match = postTextFilter(value, field);
      conditions.push(match.sql);
      params.push(...match.params);
    }
    if (filters.status) {
      conditions.push("p.status = ?");
      params.push(filters.status);
    }
    if (filters.category) {
      conditions.push("EXISTS (SELECT 1 FROM posts_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.post_id = p.id AND (c.slug = ? COLLATE NOCASE OR c.name = ? COLLATE NOCASE))");
      params.push(filters.category, filters.category);
    }
    if (filters.tags) {
      conditions.push("EXISTS (SELECT 1 FROM posts_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND instr(lower(t.name), lower(?)) > 0)");
      params.push(filters.tags);
    }
    const timeColumn = filters.trash ? "p.deleted_at" : "p.updated_at";
    if (filters.from) {
      conditions.push(`${timeColumn} >= ?`);
      params.push(filters.from);
    }
    if (filters.to) {
      conditions.push(`${timeColumn} <= ?`);
      params.push(filters.to);
    }
    return { where: conditions.join(" AND "), params, timeColumn };
  }

  listForAdmin(filters: AdminPostFilters): { items: Array<PostRecord & { ip: string | null }>; total: number } {
    const { where, params, timeColumn } = this.buildAdminListFilter(filters);
    const countRow = this.database.query<{ count: number }>(`SELECT COUNT(*) AS count FROM posts p WHERE ${where};`).get(...params);
    const total = countRow?.count ?? 0;
    const rows = this.database.query<PostRow & { ip: string | null }>(`SELECT p.*, p.last_edit_ip AS ip FROM posts p WHERE ${where}
      ORDER BY ${timeColumn} DESC, p.id DESC LIMIT ? OFFSET ?;`).all(...params, filters.pageSize, (filters.page - 1) * filters.pageSize);
    const items = this.attachTaxonomies(rows).map((post, index) => ({ ...post, ip: rows[index]?.ip ?? null }));
    return { items, total };
  }

  listTaxonomyOptions(): { tags: TaxonomyRecord[]; categories: TaxonomyRecord[] } {
    const tags = this.database.query<TaxonomyRecord>("SELECT id, name, slug FROM tags ORDER BY name;").all();
    const categories = this.database.query<TaxonomyRecord>("SELECT id, name, slug FROM categories ORDER BY name;").all();
    return { tags, categories };
  }

  getById(id: number): PostRecord | null {
    const row = this.database.query<PostRow>("SELECT p.* FROM posts p WHERE p.id = ?;").get(id);
    return row ? this.attachTaxonomies([row])[0]! : null;
  }

  publicReference(slug: string): { id: number; version: number } | null {
    return this.database.query<{ id: number; version: number }>(
      `SELECT p.id, p.version FROM posts p WHERE ${PUBLIC_POST_CONDITION} AND p.slug = ?;`,
    ).get(slug);
  }

  getPublicBySlug(slug: string): PostRecord | null {
    const row = this.database
      .query<PostRow>(`SELECT p.* FROM posts p WHERE ${PUBLIC_POST_CONDITION} AND p.slug = ?;`)
      .get(slug);
    return row ? this.attachTaxonomies([row])[0]! : null;
  }

  insertPost(post: PostPersistence, createdAt: string, ip: string | null = null): number {
    const result = this.database
      .query(
        `INSERT INTO posts (
          slug, title, summary, cover, content_markdown, content_text, content_html,
          word_count, reading_minutes, status, date, lastMod, sticky, comments,
          created_at, updated_at, version, last_edit_ip
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        post.slug,
        post.title,
        post.summary,
        post.cover,
        post.contentMarkdown,
        post.contentText,
        post.contentHtml,
        post.wordCount,
        post.readingMinutes,
        post.status,
        post.date,
        post.lastMod,
        post.sticky,
        post.comments ? 1 : 0,
        createdAt,
        post.updatedAt,
        post.version,
        ip,
      );
    return Number(result.lastInsertRowid);
  }

  updatePost(id: number, post: PostPersistence, ip: string | null = null): void {
    this.database
      .query(
        `UPDATE posts SET
          slug = ?, title = ?, summary = ?, cover = ?, content_markdown = ?,
          content_text = ?, content_html = ?, word_count = ?, reading_minutes = ?,
          status = ?, date = ?, lastMod = ?, sticky = ?, comments = ?,
          updated_at = ?, version = ?, last_edit_ip = ?
        WHERE id = ?;`,
      )
      .run(
        post.slug,
        post.title,
        post.summary,
        post.cover,
        post.contentMarkdown,
        post.contentText,
        post.contentHtml,
        post.wordCount,
        post.readingMinutes,
        post.status,
        post.date,
        post.lastMod,
        post.sticky,
        post.comments ? 1 : 0,
        post.updatedAt,
        post.version,
        ip,
        id,
      );
  }

  setStatus(id: number, status: PostStatus, updatedAt: string, version: number, ip: string | null = null): void {
    this.database
      .query("UPDATE posts SET status = ?, updated_at = ?, version = ?, last_edit_ip = ? WHERE id = ?;")
      .run(status, updatedAt, version, ip, id);
  }

  setDeleted(id: number, deletedAt: string, updatedAt: string, version: number): void {
    this.database
      .query("UPDATE posts SET deleted_at = ?, updated_at = ?, version = ? WHERE id = ?;")
      .run(deletedAt, updatedAt, version, id);
  }

  restoreDraft(id: number, slug: string, now: string, ip: string | null) {
    this.database.query(`UPDATE posts SET deleted_at=NULL, status='draft', slug=?, updated_at=?,
      version=version+1, last_edit_ip=? WHERE id=? AND deleted_at IS NOT NULL`).run(slug, now, ip, id);
  }

  purge(id: number) {
    this.database.query("DELETE FROM posts WHERE id=? AND deleted_at IS NOT NULL").run(id);
  }

  findTaxonomy(kind: TaxonomyKind, value: string): TaxonomyRecord | null {
    const bySlug = this.database
      .query<TaxonomyRecord>(`SELECT id, name, slug FROM ${kind} WHERE slug = ? COLLATE NOCASE;`)
      .get(value);
    if (bySlug) return bySlug;
    return this.database
      .query<TaxonomyRecord>(`SELECT id, name, slug FROM ${kind} WHERE name = ? COLLATE NOCASE;`)
      .get(value);
  }

  resolveOrCreateTaxonomy(
    kind: TaxonomyKind,
    input: TaxonomyPersistence,
    now: string,
  ): number {
    const config = taxonomyConfig[kind];
    const existing = this.database
      .query<TaxonomyRecord>(
        `SELECT id, name, slug FROM ${kind}
         WHERE slug = ? COLLATE NOCASE OR name = ? COLLATE NOCASE;`,
      )
      .get(input.slug, input.name);

    if (existing) {
      if (
        asciiLower(existing.slug) !== asciiLower(input.slug) ||
        asciiLower(existing.name) !== asciiLower(input.name)
      ) {
        throw new AppError("TAXONOMY_CONFLICT", `${config.label}名称或 slug 与现有记录冲突。`, 409);
      }
      return existing.id;
    }

    return Number(
      this.database
        .query(`INSERT INTO ${kind} (slug, name, created_at, updated_at) VALUES (?, ?, ?, ?);`)
        .run(input.slug, input.name, now, now).lastInsertRowid,
    );
  }

  syncTaxonomies(postId: number, kind: TaxonomyKind, taxonomyIds: number[]): void {
    const config = taxonomyConfig[kind];
    this.database.query(`DELETE FROM ${config.junction} WHERE post_id = ?;`).run(postId);
    const insert = this.database.query(
      `INSERT INTO ${config.junction} (post_id, ${config.foreignKey}) VALUES (?, ?);`,
    );
    for (const taxonomyId of taxonomyIds) insert.run(postId, taxonomyId);
  }

  updateTaxonomy(
    kind: TaxonomyKind,
    id: number,
    input: TaxonomyPersistence,
    now: string,
  ): void {
    this.database
      .query(`UPDATE ${kind} SET name = ?, slug = ?, updated_at = ? WHERE id = ?;`)
      .run(input.name, input.slug, now, id);
    this.touchTaxonomyPosts(kind, id, now);
  }

  private touchTaxonomyPosts(kind: TaxonomyKind, id: number, now: string): number {
    return this.database
      .query(
        `UPDATE posts SET version = version + 1, updated_at = ?
         WHERE id IN (SELECT post_id FROM ${taxonomyConfig[kind].junction} WHERE ${taxonomyConfig[kind].foreignKey} = ?);`,
      )
      .run(now, id).changes;
  }

  deleteCategory(id: number, now: string): number | null {
    // 先使旧编辑版本失效。外键级联只清理 posts_categories 中的关联。
    const affectedPosts = this.touchTaxonomyPosts("categories", id, now);
    const result = this.database.query("DELETE FROM categories WHERE id = ?;").run(id);
    return result.changes ? affectedPosts : null;
  }

  private taxonomyFilter(kind: TaxonomyKind, value: string): { sql: string; id: number } {
    const config = taxonomyConfig[kind];
    const taxonomy = this.findTaxonomy(kind, value);
    return {
      sql: `EXISTS (
        SELECT 1 FROM ${config.junction} relation
        WHERE relation.post_id = p.id AND relation.${config.foreignKey} = ?
      )`,
      id: taxonomy?.id ?? -1,
    };
  }

  private visibilityFilters(tag?: string, category?: string): {
    conditions: string[];
    params: SQLQueryBindings[];
  } {
    const conditions = [PUBLIC_POST_CONDITION];
    const params: SQLQueryBindings[] = [];
    if (tag !== undefined) {
      const filter = this.taxonomyFilter("tags", tag);
      conditions.push(filter.sql);
      params.push(filter.id);
    }
    if (category !== undefined) {
      const filter = this.taxonomyFilter("categories", category);
      conditions.push(filter.sql);
      params.push(filter.id);
    }
    return { conditions, params };
  }

  listPublic(query: PostListQuery): { posts: PostRecord[]; total: number } {
    const filters = this.visibilityFilters(query.tag, query.category);
    const where = filters.conditions.join(" AND ");
    const total = this.database
      .query<{ total: number }>(`SELECT COUNT(*) AS total FROM posts p WHERE ${where};`)
      .get(...filters.params)!.total;
    const rows = this.database
      .query<PostRow>(
        `SELECT p.* FROM posts p WHERE ${where}
         ORDER BY ${orderBy(query.sort)} LIMIT ? OFFSET ?;`,
      )
      .all(...filters.params, query.pageSize, (query.page - 1) * query.pageSize);
    return { posts: this.attachTaxonomies(rows), total };
  }

  searchPublic(query: PostSearchQuery): { posts: PostRecord[]; total: number } {
    const filters = this.visibilityFilters(query.tag, query.category);
    const match = postTextFilter(query.query, query.scope);
    filters.conditions.push(match.sql);
    const whereParams = [...filters.params, ...match.params];
    const where = filters.conditions.join(" AND ");
    const total = this.database
      .query<{ total: number }>(`SELECT COUNT(*) AS total FROM posts p WHERE ${where};`)
      .get(...whereParams)!.total;

    const priority =
      query.scope === "all"
        ? "CASE WHEN instr(lower(p.title),lower(?)) THEN 0 WHEN instr(lower(p.summary),lower(?)) THEN 1 ELSE 2 END"
        : "0";
    const priorityParams = query.scope === "all" ? [query.query, query.query] : [];
    const rows = this.database
      .query<PostRow>(
        `SELECT p.*, ${priority} AS match_priority FROM posts p WHERE ${where}
         ORDER BY match_priority ASC, p.date DESC, p.id DESC LIMIT ? OFFSET ?;`,
      )
      .all(
        ...priorityParams,
        ...whereParams,
        query.pageSize,
        (query.page - 1) * query.pageSize,
      );
    return { posts: this.attachTaxonomies(rows), total };
  }

  listPublicTaxonomies(
    kind: TaxonomyKind,
    query: TaxonomyListQuery,
  ): { items: TaxonomyQueryItem[]; total: number } {
    const config = taxonomyConfig[kind];
    const keywordCondition =
      query.keyword === undefined
        ? ""
        : "WHERE instr(lower(t.name), lower(?)) > 0 OR instr(lower(t.slug), lower(?)) > 0";
    const keywordParams = query.keyword === undefined ? [] : [query.keyword, query.keyword];
    const grouped = `
      SELECT t.id, t.name, t.slug, COUNT(p.id) AS post_count
      FROM ${kind} t
      JOIN ${config.junction} relation ON relation.${config.foreignKey} = t.id
      JOIN posts p ON p.id = relation.post_id AND ${PUBLIC_POST_CONDITION}
      ${keywordCondition}
      GROUP BY t.id, t.name, t.slug
      HAVING COUNT(p.id) > 0
    `;
    const total = this.database
      .query<{ total: number }>(`SELECT COUNT(*) AS total FROM (${grouped});`)
      .get(...keywordParams)!.total;
    const items = this.database
      .query<{
        id: number;
        name: string;
        slug: string;
        post_count: number;
      }>(
        `SELECT * FROM (${grouped})
         ORDER BY post_count DESC, slug ASC LIMIT ? OFFSET ?;`,
      )
      .all(...keywordParams, query.pageSize, (query.page - 1) * query.pageSize)
      .map((item) => ({
        id: item.id,
        name: item.name,
        slug: item.slug,
        postCount: item.post_count,
      }));
    return { items, total };
  }
}
