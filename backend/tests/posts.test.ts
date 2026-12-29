import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { AppError } from "../src/common/common";
import type { PagedResult, PublicPostDetail, PublicPostItem } from "../src/common/posts";
import { createDatabase, latestMigrationVersion } from "../src/database";
import { renderMarkdown } from "../src/services/markdown";
import { AdminPostService } from "../src/services/posts/admin";
import { PostWriteService } from "../src/services/posts/write";
import { createTestContext, inputFromPost, postInput, type TestContext } from "./helpers";

const contexts: TestContext[] = [];

async function context(withSamples = false): Promise<TestContext> {
  const value = await createTestContext(withSamples);
  contexts.push(value);
  return value;
}

function appError(operation: () => unknown): AppError {
  try {
    operation();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("Expected AppError.");
}

afterEach(() => {
  for (const value of contexts.splice(0)) value.cleanup();
});

describe("article schema and markdown", () => {
  test("version 2 creates all tables, reverse indexes and accepts empty datasets", async () => {
    const ctx = await context();
    expect(latestMigrationVersion).toBeGreaterThanOrEqual(6);
    expect(ctx.database.check().ok).toBe(true);

    const names = ctx.database
      .query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%';",
      )
      .all()
      .map((row) => row.name);
    for (const expected of [
      "posts",
      "tags",
      "categories",
      "posts_tags",
      "posts_categories",
      "idx_posts_public_latest",
      "idx_posts_public_home",
      "idx_posts_tags_tag_post",
      "idx_posts_categories_category_post",
    ]) {
      expect(names).toContain(expected);
    }

    expect(ctx.query.listPosts({ page: 1, pageSize: 10, sort: "latest" }).total).toBe(0);
    expect(ctx.query.listTaxonomies("tags", { page: 1, pageSize: 10 }).items).toEqual([]);
    expect(ctx.query.listTaxonomies("categories", { page: 1, pageSize: 10 }).items).toEqual([]);
  });

  test("an existing version 1 database upgrades through the current version", () => {
    const directory = mkdtempSync(join(process.cwd(), "data", ".test-upgrade-"));
    const path = join(directory, "upgrade.sqlite");
    const legacy = new Database(path, { create: true, strict: true });
    legacy.exec(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY CHECK (version > 0),
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      ) STRICT;
      INSERT INTO schema_migrations (version, name) VALUES (1, 'initial_baseline');
    `);
    legacy.close();

    const database = createDatabase({ path });
    try {
      expect(database.runMigrations()).toEqual({ currentVersion: latestMigrationVersion, applied: Array.from({ length: latestMigrationVersion - 1 }, (_, i) => i + 2) });
      expect(database.check().ok).toBe(true);
      const tables = database
        .query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table';")
        .all()
        .map((row) => row.name);
      for (const table of ["posts", "tags", "categories", "posts_tags", "posts_categories"]) {
        expect(tables).toContain(table);
      }
    } finally {
      database.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("unique slugs, foreign keys and composite relation keys are enforced", async () => {
    const ctx = await context();
    await ctx.write.createPublished(postInput());
    await expect(ctx.write.createPublished(postInput())).rejects.toMatchObject({
      code: "SLUG_CONFLICT",
      status: 409,
    });
    expect(() => ctx.database.query(
      "INSERT INTO posts_tags (post_id, tag_id) VALUES (?, ?);",
    ).run(999, 999)).toThrow(/FOREIGN KEY constraint failed/);

    const post = ctx.repository.getPublicBySlug("sample-post")!;
    const tag = await ctx.write.createPublished(postInput({
      slug: "related-post",
      tags: [{ name: "blog" }],
    }));
    const blog = ctx.repository.findTaxonomy("tags", "blog")!;
    expect(() => ctx.database.query(
      "INSERT INTO posts_tags (post_id, tag_id) VALUES (?, ?);",
    ).run(tag.id, blog.id)).toThrow(/UNIQUE constraint failed/);
    expect(post.tags).toEqual([]);
  });

  test("Markdown keeps unknown code languages and renders fenced math alongside highlighted code", async () => {
    const { html } = await renderMarkdown(
      "```unknown-lang\n<unsafe>\n```\n\n```math\na^2\n```\n\n```ts\nconst x = 1;\n```",
    );
    expect(html).toContain("unknown-lang</span>");
    expect(html).not.toContain("<unsafe>");
    expect(html).toContain("katex-display");
    expect(html).toContain("--shiki-dark");
  });

  test("Markdown rendering sanitizes HTML and derives searchable text", async () => {
    const rendered = await renderMarkdown(
      "---\r\ntitle: hidden\r\n---\r\n# 标题\r\n\r\n- 第一项\r\n- 第二项\r\n\r\n```ts\r\nconst x = 1;\r\n```\r\n\r\n<script>alert(1)</script>\r\n\r\n<img src=\"x\" onerror=\"alert(1)\">\r\n\r\n$a+b$",
    );

    expect(rendered.html).toContain("id=\"标题\"");
    expect(rendered.html).not.toContain("script");
    expect(rendered.html).not.toContain("onerror");
    expect(rendered.html).not.toContain("alert(1)");
    expect(rendered.html).toContain("katex");
    expect(rendered.text).toContain("标题");
    expect(rendered.text).toContain("第一项");
    expect(rendered.text).toContain("const x = 1;");
    expect(rendered.text).not.toContain("title: hidden");
    expect(rendered.text).not.toContain("alert(1)");
    expect(rendered.text).not.toContain("\r");
    expect(rendered.wordCount).toBeGreaterThan(0);
    expect(rendered.readingMinutes).toBeGreaterThan(0);
  });
});

describe("public API queries", () => {
  test("Q01: latest, home, pagination and public API share ordering", async () => {
    const ctx = await context(true);
    const latest = ctx.query.listPosts({ page: 1, pageSize: 2, sort: "latest" });
    expect(latest.items.map((post) => post.slug)).toEqual(["new-note", "video-note"]);
    expect(latest.total).toBe(3);
    expect(latest.hasMore).toBe(true);

    const secondPage = ctx.query.listPosts({ page: 2, pageSize: 2, sort: "latest" });
    expect(secondPage.items.map((post) => post.slug)).toEqual(["guide-old"]);
    expect(secondPage.hasMore).toBe(false);
    expect(ctx.query.listPosts({ page: 1, pageSize: 2, sort: "home" }).items[0]!.slug).toBe("guide-old");

    const response = await ctx.app.request("/api/public/posts?sort=latest&page=1&pageSize=2");
    expect(response.status).toBe(200);
    const body = (await response.json()) as PagedResult<PublicPostItem>;
    expect(body.items.map((post) => post.slug)).toEqual(latest.items.map((post) => post.slug));
    expect(body.total).toBe(3);

    const category = ctx.query.listPosts({
      page: 1,
      pageSize: 10,
      sort: "latest",
      category: "guide",
    });
    expect(category.items.map((post) => post.slug)).toEqual(["video-note", "guide-old"]);
  });

  test("Q02: public tag and category counts exclude private associations", async () => {
    const ctx = await context(true);
    const tags = ctx.query.listTaxonomies("tags", { page: 1, pageSize: 10 });
    expect(tags.items.map((tag) => [tag.slug, tag.postCount])).toEqual([
      ["blog", 2],
      ["video", 1],
    ]);
    expect(tags.items.some((tag) => tag.slug === "internal")).toBe(false);

    const categories = ctx.query.listTaxonomies("categories", { page: 1, pageSize: 10 });
    expect(categories.items).toEqual([
      { name: "教程", slug: "guide", postCount: 2, url: "/categories/guide" },
    ]);

    const response = await ctx.app.request("/api/public/tags");
    expect(response.status).toBe(200);
    const body = (await response.json()) as typeof tags;
    expect(body.items).toEqual(tags.items);
    expect(ctx.query.listPosts({ page: 1, pageSize: 10, sort: "latest", tag: "VIDEO" }).items.map((post) => post.slug)).toEqual(["video-note"]);
    expect(ctx.query.listPosts({ page: 1, pageSize: 10, sort: "latest", tag: "internal" }).total).toBe(0);
  });

  test("Q03: literal search, scopes, snippets and public search API agree", async () => {
    const ctx = await context(true);
    const search = (query: string, scope: "all" | "content" = "all", tag?: string) =>
      ctx.query.searchPosts({ page: 1, pageSize: 10, query, scope, tag });

    expect(search("bvid").items.map((post) => post.slug)).toEqual(["new-note", "video-note"]);
    const content = search("bvid", "content");
    expect(content.items.map((post) => post.slug)).toEqual(["video-note"]);
    expect(content.items[0]!.matchedFields).toEqual(["content"]);
    expect(content.items[0]!.matchOffset).toBeGreaterThan(5000);
    expect(content.items[0]!.snippet).toContain("id 填 bvid");
    expect(search("bvid", "content", "blog").items.map((post) => post.slug)).toEqual(["video-note"]);
    expect(search("嵌入", "content").items[0]!.slug).toBe("video-note");
    expect(search("50%", "content").items[0]!.snippet).toContain("50%");
    expect(search("_").total).toBe(0);

    const response = await ctx.app.request("/api/public/search?query=bvid&scope=content&tag=blog");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      items: Array<{ slug: string; matchOffset: number | null }>;
    };
    expect(body.items.map((post) => post.slug)).toEqual(["video-note"]);
    expect(body.items[0]!.matchOffset).toBe(content.items[0]!.matchOffset);
  });

  test("Q06: drafts and soft-deleted posts are invisible everywhere", async () => {
    const ctx = await context(true);
    for (const privateWord of ["雾蓝草稿", "灰紫撤回"]) {
      expect(ctx.query.searchPosts({ page: 1, pageSize: 10, query: privateWord, scope: "all" }).total).toBe(0);
    }
    for (const slug of ["hidden-note", "removed-note", "missing-note"]) {
      expect(appError(() => ctx.query.getPost(slug)).code).toBe("NOT_FOUND");
      const response = await ctx.app.request(`/api/public/posts/${slug}`);
      expect(response.status).toBe(404);
      const body = await response.text();
      expect(body).not.toContain("雾蓝草稿");
      expect(body).not.toContain("灰紫撤回");
    }
    expect(ctx.query.listPosts({ page: 1, pageSize: 10, sort: "latest" }).total).toBe(3);
  });

  test("Q08: draft, publish, edit, rename, withdraw and delete take effect immediately", async () => {
    const ctx = await context();
    const draft = await ctx.write.createDraft(postInput({
      slug: "lifecycle-old",
      title: "生命周期",
      contentMarkdown: "旧词与原始正文。",
      tags: [{ name: "blog" }],
    }));
    expect(appError(() => ctx.query.getPost(draft.slug)).code).toBe("NOT_FOUND");

    const published = ctx.write.publishPost(draft.id, draft.version);
    expect(published.version).toBe(2);
    expect(ctx.query.getPost(published.slug).slug).toBe("lifecycle-old");

    const edited = await ctx.write.editPost(published.id, postInput({
      slug: "lifecycle-new",
      title: "生命周期更新",
      contentMarkdown: "新词替代原文。",
      tags: [{ name: "video" }],
    }), published.version);
    expect(edited.version).toBe(3);
    expect(edited.lastMod).toBe(edited.updatedAt);
    expect(appError(() => ctx.query.getPost("lifecycle-old")).code).toBe("NOT_FOUND");
    expect(ctx.query.getPost("lifecycle-new").slug).toBe("lifecycle-new");
    expect(ctx.query.searchPosts({ page: 1, pageSize: 10, query: "旧词", scope: "content" }).total).toBe(0);
    expect(ctx.query.searchPosts({ page: 1, pageSize: 10, query: "新词", scope: "content" }).total).toBe(1);
    expect(edited.tags.map((tag) => tag.slug)).toEqual(["video"]);

    const withdrawn = ctx.write.unpublishPost(edited.id, edited.version);
    expect(withdrawn.version).toBe(4);
    expect(appError(() => ctx.query.getPost(withdrawn.slug)).code).toBe("NOT_FOUND");

    const republished = ctx.write.publishPost(withdrawn.id, withdrawn.version);
    const removed = ctx.write.softDeletePost(republished.id, republished.version);
    expect(removed.deletedAt).not.toBeNull();
    expect(appError(() => ctx.query.getPost(removed.slug)).code).toBe("NOT_FOUND");
  });

  test("edits refresh both timestamps when the editor sends a null or stale lastMod", async () => {
    const ctx = await context();
    let now = "2026-12-28T08:38:00.000Z";
    const write = new PostWriteService(ctx.database, ctx.repository, () => new Date(now));
    const draft = await write.createDraft(postInput({ date: now }));
    expect(draft.lastMod).toBeNull();

    now = "2026-12-28T09:01:00.000Z";
    const revised = await write.editPost(draft.id, inputFromPost(draft, { title: "更新标题" }), draft.version);
    expect(revised).toMatchObject({ date: draft.date, lastMod: now, updatedAt: now });

    now = "2026-12-28T16:01:00.000Z";
    const input = inputFromPost(revised, { contentMarkdown: "更新正文。" });
    const published = await write.editPost(revised.id, input, revised.version, "published");
    expect(published).toMatchObject({ date: draft.date, lastMod: now, updatedAt: now });
    expect(ctx.query.getPost(published.slug).lastMod).toBe(now);
  });

  test("failed relationship writes roll back content, associations and version", async () => {
    const ctx = await context();
    const original = await ctx.write.createPublished(postInput({
      slug: "rollback-post",
      title: "回滚前标题",
      contentMarkdown: "回滚前正文。",
      tags: [{ name: "blog" }],
    }));
    const trigger = new Database(ctx.database.databasePath, { create: false, readwrite: true });
    trigger.exec(`
      CREATE TRIGGER force_relation_failure BEFORE INSERT ON posts_tags
      BEGIN SELECT RAISE(ABORT, 'forced relation failure'); END;
    `);
    trigger.close();

    let failure: unknown;
    try {
      await ctx.write.editPost(original.id, postInput({
        slug: "rollback-post",
        title: "不应提交标题",
        contentMarkdown: "不应提交正文。",
        tags: [{ name: "new-tag" }],
      }), original.version);
    } catch (error) {
      failure = error;
    }
    expect(String(failure)).toContain("forced relation failure");

    const after = ctx.repository.getById(original.id)!;
    expect(after.title).toBe("回滚前标题");
    expect(after.contentText).toBe("回滚前正文。");
    expect(after.version).toBe(original.version);
    expect(after.tags.map((tag) => tag.slug)).toEqual(["blog"]);
    expect(ctx.repository.findTaxonomy("tags", "new-tag")).toBeNull();
  });

  test("equal dates use id order and taxonomy rename invalidates post versions", async () => {
    const ctx = await context();
    const first = await ctx.write.createPublished(postInput({
      slug: "tie-first",
      title: "并列一",
      tags: [{ name: "blog" }],
    }));
    const second = await ctx.write.createPublished(postInput({
      slug: "tie-second",
      title: "并列二",
      date: first.date,
    }));
    expect(ctx.query.listPosts({ page: 1, pageSize: 10, sort: "latest" }).items.map((post) => post.slug)).toEqual([
      "tie-second",
      "tie-first",
    ]);

    const blog = ctx.repository.findTaxonomy("tags", "blog")!;
    ctx.write.renameTaxonomy("tags", blog.id, { name: "写作", slug: "writing" });
    const renamed = ctx.repository.getById(first.id)!;
    const unrelated = ctx.repository.getById(second.id)!;
    expect(renamed.version).toBe(first.version + 1);
    expect(renamed.tags[0]!.slug).toBe("writing");
    expect(unrelated.version).toBe(second.version);
  });

  test("anonymous write methods and invalid public pagination are not exposed", async () => {
    const ctx = await context(true);
    const writeResponse = await ctx.app.request("/api/public/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(postInput()),
    });
    expect(writeResponse.status).toBe(404);
    expect(ctx.query.listPosts({ page: 1, pageSize: 10, sort: "latest" }).total).toBe(3);

    const invalidResponse = await ctx.app.request("/api/public/posts?page=0&pageSize=51");
    expect(invalidResponse.status).toBe(400);
    expect(((await invalidResponse.json()) as { code: string }).code).toBe("INVALID_ARGUMENT");
  });
});

describe("admin post list queries", () => {
  test("后台列表批量加载标签和分类并保持筛选、排序、IP 与固定查询数", async () => {
    const ctx = await context();
    const sharedDate = "2024-05-01T00:00:00.000Z";
    const createdIds: number[] = [];
    for (let index = 0; index < 4; index++) {
      const post = await ctx.write.createPublished(postInput({
        slug: `release-${index}`,
        title: `版本发布 ${index}`,
        date: sharedDate,
        tags: [{ name: "release" }, { name: "news" }],
        categories: [{ name: "产品动态", slug: "product" }],
      }), `203.0.113.${index + 1}`);
      createdIds.push(post.id);
    }
    ctx.database.query("UPDATE posts SET updated_at = ? WHERE slug LIKE 'release-%'").run(sharedDate);
    await ctx.write.createPublished(postInput({
      slug: "other-note",
      title: "其他文章",
      tags: [{ name: "daily" }],
      categories: [{ name: "随笔", slug: "essay" }],
    }));
    const adminPosts = new AdminPostService(ctx.database, ctx.repository, ctx.write);
    const filters = { page: 1, pageSize: 20, tags: "release", category: "产品动态", status: "published" as const };
    const expected = adminPosts.list(filters);
    expect(expected.items.map((post) => post.id)).toEqual([...createdIds].sort((left, right) => right - left));
    expect(expected.items[0]?.tags.map((tag) => tag.slug)).toEqual(["news", "release"]);
    expect(expected.items[0]?.categories.map((category) => category.slug)).toEqual(["product"]);
    expect(expected.items[3]?.ip).toBe("203.0.113.1");

    const originalQuery = ctx.database.query;
    const statements: string[] = [];
    ctx.database.query = ((sql: string) => {
      statements.push(sql);
      return originalQuery.call(ctx.database, sql);
    }) as typeof ctx.database.query;
    let actual: ReturnType<AdminPostService["list"]>;
    try {
      actual = adminPosts.list(filters);
    } finally {
      ctx.database.query = originalQuery;
    }

    expect(actual).toEqual(expected);
    expect(statements.length).toBeLessThanOrEqual(4);
    expect(adminPosts.taxonomies()).toEqual({
      tags: expect.arrayContaining([expect.objectContaining({ name: "release" })]),
      categories: expect.arrayContaining([expect.objectContaining({ slug: "product" })]),
    });
  });
});
