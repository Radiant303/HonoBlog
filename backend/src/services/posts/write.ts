import { AppError } from "../../common/common";
import type {
  PostRecord,
  PostStatus,
  PostWriteInput,
  TaxonomyInput,
} from "../../common/posts";
import type { AppDatabase } from "../../database";
import {
  PostRepository,
  type PostPersistence,
  type TaxonomyKind,
  type TaxonomyPersistence,
} from "../../database/posts";
import {
  assertInteger,
  assertText,
  normalizeDate,
  normalizePostSlug,
  normalizeTaxonomySlug,
} from "../../utils/text";
import { renderMarkdown } from "../markdown";

function optionalText(value: string | null | undefined, field: string, maximum: number): string | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  return assertText(value, field, maximum);
}

function normalizeTaxonomies(
  inputs: TaxonomyInput[] | undefined,
  kind: TaxonomyKind,
): TaxonomyPersistence[] {
  if (inputs === undefined) return [];
  if (!Array.isArray(inputs)) {
    throw new AppError("INVALID_ARGUMENT", `${kind} 必须是数组。`, 400);
  }

  const label = kind === "tags" ? "标签" : "分类";
  const result: TaxonomyPersistence[] = [];
  const seen = new Set<string>();
  for (const input of inputs) {
    if (!input || typeof input !== "object") {
      throw new AppError("INVALID_ARGUMENT", `${label}条目必须是对象。`, 400);
    }
    const name = assertText(input.name, `${label}名称`, kind === "categories" ? 20 : 64);
    const slug = normalizeTaxonomySlug(input.slug ?? name, label);
    const key = slug.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ name, slug });
  }
  return result;
}

export class PostWriteService {
  constructor(
    private readonly database: AppDatabase,
    private readonly posts: PostRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  private now(): string {
    return this.clock().toISOString();
  }

  private requiredPost(id: number): PostRecord {
    const post = this.posts.getById(assertInteger(id, "id", 1, Number.MAX_SAFE_INTEGER));
    if (!post || post.deletedAt) {
      throw new AppError("NOT_FOUND", "文章不存在。", 404);
    }
    return post;
  }

  private checkVersion(post: PostRecord, expectedVersion?: number): void {
    if (expectedVersion === undefined) return;
    const expected = assertInteger(expectedVersion, "version", 1, Number.MAX_SAFE_INTEGER);
    if (post.version !== expected) {
      throw new AppError("VERSION_CONFLICT", "文章版本已变化，请重新读取后再保存。", 409);
    }
  }

  private async persistence(
    input: PostWriteInput,
    status: PostStatus,
    current?: PostRecord,
  ): Promise<{
    post: PostPersistence;
    tags: TaxonomyPersistence[];
    categories: TaxonomyPersistence[];
  }> {
    if (!input || typeof input !== "object") {
      throw new AppError("INVALID_ARGUMENT", "文章输入必须是对象。", 400);
    }
    if (typeof input.contentMarkdown !== "string") {
      throw new AppError("INVALID_ARGUMENT", "contentMarkdown 必须是字符串。", 400);
    }
    const sticky = input.sticky ?? 0;
    const comments = input.comments ?? true;
    if (typeof comments !== "boolean") {
      throw new AppError("INVALID_ARGUMENT", "comments 必须是布尔值。", 400);
    }
    const now = this.now();
    const rendered = await renderMarkdown(input.contentMarkdown);
    const lastMod =
      input.lastMod === null
        ? null
        : input.lastMod !== undefined
          ? normalizeDate(input.lastMod, "lastMod")
          : current
            ? now
            : null;

    return {
      post: {
        slug: normalizePostSlug(input.slug),
        title: assertText(input.title, "title", 200),
        summary: optionalText(input.summary, "summary", 160),
        cover: optionalText(input.cover, "cover", 500),
        contentMarkdown: input.contentMarkdown.replace(/\r\n?/g, "\n"),
        contentText: rendered.text,
        contentHtml: rendered.html,
        wordCount: rendered.wordCount,
        readingMinutes: rendered.readingMinutes,
        status,
        date: normalizeDate(input.date),
        lastMod,
        sticky: assertInteger(sticky, "sticky", 0, 1_000_000),
        comments,
        updatedAt: now,
        version: current ? current.version + 1 : 1,
      },
      tags: normalizeTaxonomies(input.tags, "tags"),
      categories: normalizeTaxonomies(input.categories, "categories"),
    };
  }

  private mapWriteError(error: unknown): never {
    if (error instanceof AppError) throw error;
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE constraint failed: posts.slug")) {
      throw new AppError("SLUG_CONFLICT", "文章 slug 已存在。", 409);
    }
    if (message.includes("UNIQUE constraint failed")) {
      throw new AppError("TAXONOMY_CONFLICT", "标签或分类名称、slug 已存在。", 409);
    }
    throw error;
  }

  private async create(input: PostWriteInput, status: PostStatus, ip: string | null): Promise<PostRecord> {
    const prepared = await this.persistence(input, status);
    const now = this.now();
    try {
      const id = this.database.transaction(() => {
        const postId = this.posts.insertPost(prepared.post, now, ip);
        const tagIds = prepared.tags.map((tag) =>
          this.posts.resolveOrCreateTaxonomy("tags", tag, now),
        );
        const categoryIds = prepared.categories.map((category) =>
          this.posts.resolveOrCreateTaxonomy("categories", category, now),
        );
        this.posts.syncTaxonomies(postId, "tags", tagIds);
        this.posts.syncTaxonomies(postId, "categories", categoryIds);
        return postId;
      });
      return this.posts.getById(id)!;
    } catch (error) {
      this.mapWriteError(error);
    }
  }

  createDraft(input: PostWriteInput, ip: string | null = null): Promise<PostRecord> {
    return this.create(input, "draft", ip);
  }

  createPublished(input: PostWriteInput, ip: string | null = null): Promise<PostRecord> {
    return this.create(input, "published", ip);
  }

  async editPost(id: number, input: PostWriteInput, expectedVersion?: number, status?: PostStatus, ip: string | null = null): Promise<PostRecord> {
    const current = this.requiredPost(id);
    this.checkVersion(current, expectedVersion);
    const prepared = await this.persistence(input, status ?? current.status, current);

    try {
      this.database.transaction(() => {
        const latest = this.requiredPost(id);
        if (latest.version !== current.version) {
          throw new AppError("VERSION_CONFLICT", "文章版本已变化，请重新读取后再保存。", 409);
        }
        this.posts.updatePost(id, prepared.post, ip);
        const tagIds = prepared.tags.map((tag) =>
          this.posts.resolveOrCreateTaxonomy("tags", tag, prepared.post.updatedAt),
        );
        const categoryIds = prepared.categories.map((category) =>
          this.posts.resolveOrCreateTaxonomy("categories", category, prepared.post.updatedAt),
        );
        this.posts.syncTaxonomies(id, "tags", tagIds);
        this.posts.syncTaxonomies(id, "categories", categoryIds);
      });
      return this.posts.getById(id)!;
    } catch (error) {
      this.mapWriteError(error);
    }
  }

  publishPost(id: number, expectedVersion?: number, ip: string | null = null): PostRecord {
    const post = this.requiredPost(id);
    this.checkVersion(post, expectedVersion);
    if (post.status === "published") return post;
    this.database.transaction(() => {
      this.posts.setStatus(id, "published", this.now(), post.version + 1, ip);
    });
    return this.posts.getById(id)!;
  }

  unpublishPost(id: number, expectedVersion?: number, ip: string | null = null): PostRecord {
    const post = this.requiredPost(id);
    this.checkVersion(post, expectedVersion);
    if (post.status === "draft") return post;
    this.database.transaction(() => {
      this.posts.setStatus(id, "draft", this.now(), post.version + 1, ip);
    });
    return this.posts.getById(id)!;
  }

  softDeletePost(id: number, expectedVersion?: number): PostRecord {
    const post = this.requiredPost(id);
    this.checkVersion(post, expectedVersion);
    this.database.transaction(() => {
      const latest = this.requiredPost(id);
      if (latest.version !== post.version) {
        throw new AppError("VERSION_CONFLICT", "文章版本已变化，请重新读取后再删除。", 409);
      }
      const now = this.now();
      this.posts.setDeleted(id, now, now, post.version + 1);
    });
    return this.posts.getById(id)!;
  }

  renameTaxonomy(
    kind: TaxonomyKind,
    id: number,
    input: TaxonomyInput,
  ): TaxonomyPersistence {
    const normalized = normalizeTaxonomies([input], kind)[0]!;
    const existingBySlug = this.posts.findTaxonomy(kind, normalized.slug);
    const existingByName = this.posts.findTaxonomy(kind, normalized.name);
    if (
      (existingBySlug && existingBySlug.id !== id) ||
      (existingByName && existingByName.id !== id)
    ) {
      throw new AppError("TAXONOMY_CONFLICT", "名称或 slug 已被其他记录使用。", 409);
    }

    this.database.transaction(() => {
      this.posts.updateTaxonomy(kind, id, normalized, this.now());
    });
    return normalized;
  }
}
