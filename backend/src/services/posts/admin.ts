import type { SQLQueryBindings } from "bun:sqlite";
import { AppError } from "../../common/common";
import type { PostWriteInput } from "../../common/posts";
import type { AppDatabase } from "../../database/connection";
import { postTextFilter, type PostRepository } from "../../database/posts";
import { AuthRepository } from "../../database/auth";
import { assertInteger, assertText, normalizePostSlug } from "../../utils/text";
import { renderMarkdown } from "../markdown";
import { PostWriteService } from "./write";

export interface AdminPostFilters {
  page: number; pageSize: number; title?: string; content?: string; tags?: string;
  status?: "draft" | "published"; category?: string; from?: string; to?: string; trash?: boolean;
}
export class AdminPostService {
  private readonly auditLog: AuthRepository;
  constructor(private readonly database: AppDatabase, private readonly posts: PostRepository,
    readonly write: PostWriteService = new PostWriteService(database, posts)) {
    this.auditLog = new AuthRepository(database);
  }
  list(filters: AdminPostFilters) {
    const conditions = [filters.trash ? "p.deleted_at IS NOT NULL" : "p.deleted_at IS NULL"], params: SQLQueryBindings[] = [];
    for (const field of ["title", "content"] as const) {
      const value = filters[field];
      if (!value) continue;
      const match = postTextFilter(value, field);
      conditions.push(match.sql);
      params.push(...match.params);
    }
    if (filters.status) { conditions.push("p.status = ?"); params.push(filters.status); }
    if (filters.category) { conditions.push("EXISTS (SELECT 1 FROM posts_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.post_id = p.id AND (c.slug = ? COLLATE NOCASE OR c.name = ? COLLATE NOCASE))"); params.push(filters.category, filters.category); }
    if (filters.tags) { conditions.push("EXISTS (SELECT 1 FROM posts_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND instr(lower(t.name), lower(?)) > 0)"); params.push(filters.tags); }
    const timeColumn = filters.trash ? 'p.deleted_at' : 'p.updated_at';
    if (filters.from) { conditions.push(`${timeColumn} >= ?`); params.push(filters.from); }
    if (filters.to) { conditions.push(`${timeColumn} <= ?`); params.push(filters.to); }
    const where = conditions.join(" AND ");
    const total = this.database.query<{ count: number }>(`SELECT COUNT(*) AS count FROM posts p WHERE ${where};`).get(...params)!.count;
    const rows = this.database.query<{ id: number; ip: string | null }>(`SELECT p.id, p.last_edit_ip AS ip FROM posts p WHERE ${where}
      ORDER BY ${timeColumn} DESC, p.id DESC LIMIT ? OFFSET ?;`).all(...params, filters.pageSize, (filters.page - 1) * filters.pageSize);
    const items = rows.map(({ id, ip }) => ({ ...this.posts.getById(id)!, ip }));
    return { items, page: filters.page, pageSize: filters.pageSize, total, hasMore: filters.page * filters.pageSize < total };
  }
  get(id: number) {
    const post = this.posts.getById(assertInteger(id, "id", 1, Number.MAX_SAFE_INTEGER));
    if (!post || post.deletedAt) throw new AppError("NOT_FOUND", "文章不存在。", 404);
    return post;
  }
  trashAction(id: number, version: number, actor: number, action: "restore" | "purge", slug?: unknown, ip: string | null = null) {
    return this.database.transaction(() => {
      const post = this.posts.getById(id);
      if (!post?.deletedAt) throw new AppError("NOT_FOUND", "回收站中没有这篇文章。", 404);
      if (post.version !== version) throw new AppError("VERSION_CONFLICT", "文章已变化，请刷新回收站。", 409);
      if (action === "restore") {
        const next = slug === undefined ? post.slug : normalizePostSlug(slug);
        try { this.posts.restoreDraft(id, next, new Date().toISOString(), ip); }
        catch (error) {
          if (String(error).includes("UNIQUE constraint failed: posts.slug")) {
            throw new AppError("SLUG_CONFLICT", "这个网址已被占用，请修改后再恢复。", 409);
          }
          throw error;
        }
      } else this.posts.purge(id);
      this.audit(actor, `posts.${action}`, id, action === "restore" ? version + 1 : version);
      return { id, action };
    });
  }
  taxonomies() {
    return { tags: this.database.query("SELECT id, name, slug FROM tags ORDER BY name;").all(),
      categories: this.database.query("SELECT id, name, slug FROM categories ORDER BY name;").all() };
  }
  deleteCategory(id: number, actorUserId: number) {
    assertInteger(id, "分类 ID", 1, Number.MAX_SAFE_INTEGER);
    return this.database.transaction(() => {
      const now = new Date().toISOString();
      const affectedPosts = this.posts.deleteCategory(id, now);
      if (affectedPosts === null) throw new AppError("NOT_FOUND", "分类不存在。", 404);
      this.auditLog.audit(actorUserId, "categories.delete", String(id), now, { affectedPosts });
      return { affectedPosts };
    });
  }
  async preview(markdown: unknown) {
    if (typeof markdown !== "string" || markdown.length > 1_000_000) throw new AppError("INVALID_ARGUMENT", "Markdown 必须是长度不超过 1000000 的字符串。", 400);
    const rendered = await renderMarkdown(markdown);
    return { contentHtml: rendered.html, contentText: rendered.text, wordCount: rendered.wordCount, readingMinutes: rendered.readingMinutes };
  }
  bulkDelete(items: unknown, actorUserId: number) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) throw new AppError("INVALID_ARGUMENT", "请选择 1 至 100 篇文章。", 400);
    const parsed = items.map((item) => {
      if (!item || typeof item !== "object") throw new AppError("INVALID_ARGUMENT", "删除条目无效。", 400);
      const value = item as Record<string, unknown>;
      return { id: assertInteger(value.id, "id", 1, Number.MAX_SAFE_INTEGER), version: assertInteger(value.version, "version", 1, Number.MAX_SAFE_INTEGER) };
    });
    this.database.transaction(() => {
      for (const item of parsed) this.write.softDeletePost(item.id, item.version);
      this.auditLog.audit(actorUserId, "posts.bulk_delete", "posts", new Date().toISOString(), { ids: parsed.map((item) => item.id) });
    });
    return { deleted: parsed.length };
  }
  audit(actorUserId: number, action: string, id: number, version: number): void {
    this.auditLog.audit(actorUserId, action, id.toString(), new Date().toISOString(), { version });
  }
  postInput(body: Record<string, unknown>): PostWriteInput {
    const post = body.post;
    if (!post || typeof post !== "object" || Array.isArray(post)) throw new AppError("INVALID_ARGUMENT", "post 必须是文章对象。", 400);
    return post as PostWriteInput;
  }
  status(body: Record<string, unknown>): "draft" | "published" {
    if (body.status !== "draft" && body.status !== "published") throw new AppError("INVALID_ARGUMENT", "status 只能是 draft 或 published。", 400);
    return body.status;
  }
  version(body: Record<string, unknown>): number {
    if (body.version === undefined) throw new AppError("INVALID_ARGUMENT", "version 必须是正整数。", 400);
    return assertInteger(body.version, "version", 1, Number.MAX_SAFE_INTEGER);
  }
  filterText(value: unknown, field: string): string | undefined {
    return typeof value === "string" && value.trim() ? assertText(value, field, 200) : undefined;
  }
}
