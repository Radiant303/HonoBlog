import type { SQLQueryBindings } from "bun:sqlite";
import { AppError } from "../../common/common";
import type { PostWriteInput } from "../../common/posts";
import type { AppDatabase } from "../../database/connection";
import type { PostRepository } from "../../database/posts";
import { AuthRepository } from "../../database/auth";
import { assertInteger, assertText } from "../../utils/text";
import { renderMarkdown } from "../markdown";
import { PostWriteService } from "./write";

export interface AdminPostFilters {
  page: number; pageSize: number; title?: string; content?: string; tags?: string;
  status?: "draft" | "published"; category?: string; from?: string; to?: string;
}
export class AdminPostService {
  private readonly auditLog: AuthRepository;
  constructor(private readonly database: AppDatabase, private readonly posts: PostRepository,
    readonly write: PostWriteService = new PostWriteService(database, posts)) {
    this.auditLog = new AuthRepository(database);
  }
  list(filters: AdminPostFilters) {
    const conditions = ["p.deleted_at IS NULL"], params: SQLQueryBindings[] = [];
    const like = (field: string, value?: string) => { if (value) { conditions.push(`instr(lower(${field}), lower(?)) > 0`); params.push(value); } };
    like("p.title", filters.title); like("p.content_text", filters.content);
    if (filters.status) { conditions.push("p.status = ?"); params.push(filters.status); }
    if (filters.category) { conditions.push("EXISTS (SELECT 1 FROM posts_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.post_id = p.id AND (c.slug = ? COLLATE NOCASE OR c.name = ? COLLATE NOCASE))"); params.push(filters.category, filters.category); }
    if (filters.tags) { conditions.push("EXISTS (SELECT 1 FROM posts_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND instr(lower(t.name), lower(?)) > 0)"); params.push(filters.tags); }
    if (filters.from) { conditions.push("p.updated_at >= ?"); params.push(filters.from); }
    if (filters.to) { conditions.push("p.updated_at <= ?"); params.push(filters.to); }
    const where = conditions.join(" AND ");
    const total = this.database.query<{ count: number }>(`SELECT COUNT(*) AS count FROM posts p WHERE ${where};`).get(...params)!.count;
    const rows = this.database.query<{ id: number; ip: string | null }>(`SELECT p.id, p.last_edit_ip AS ip FROM posts p WHERE ${where}
      ORDER BY p.updated_at DESC, p.id DESC LIMIT ? OFFSET ?;`).all(...params, filters.pageSize, (filters.page - 1) * filters.pageSize);
    const items = rows.map(({ id, ip }) => ({ ...this.posts.getById(id)!, ip }));
    return { items, page: filters.page, pageSize: filters.pageSize, total, hasMore: filters.page * filters.pageSize < total };
  }
  get(id: number) {
    const post = this.posts.getById(assertInteger(id, "id", 1, Number.MAX_SAFE_INTEGER));
    if (!post || post.deletedAt) throw new AppError("NOT_FOUND", "文章不存在。", 404);
    return post;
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
