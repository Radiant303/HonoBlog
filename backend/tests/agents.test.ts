import { afterEach, describe, expect, test } from "bun:test";
import type { ToolFailure } from "../src/services/agents";
import { createTestContext, inputFromPost, postInput, type TestContext } from "./helpers";

const contexts: TestContext[] = [];

async function context(withSamples = false): Promise<TestContext> {
  const value = await createTestContext(withSamples);
  contexts.push(value);
  return value;
}

function success<Result extends object>(result: Result | ToolFailure): Result {
  if ("code" in result) throw new Error(`Tool failed: ${result.code} ${result.message}`);
  return result;
}

afterEach(() => {
  for (const value of contexts.splice(0)) value.cleanup();
});

describe("read-only agent tools", () => {
  test("Q01: list_posts paginates latest and home and matches public API", async () => {
    const ctx = await context(true);
    const latest = success(ctx.tools.listPosts.execute({ pageSize: 2, sort: "latest" }, ctx.runtime));
    expect(latest.resultId).toBe("test-result-1");
    expect(latest.items.map((post) => post.slug)).toEqual(["new-note", "video-note"]);
    expect(latest.total).toBe(3);
    expect(latest.hasMore).toBe(true);
    expect(Object.keys(latest.items[0]!)).toEqual([
      "slug",
      "title",
      "url",
      "date",
      "lastMod",
      "summary",
      "tags",
      "version",
    ]);

    const second = success(ctx.tools.listPosts.execute({ page: 2, pageSize: 2 }, ctx.runtime));
    expect(second.items.map((post) => post.slug)).toEqual(["guide-old"]);
    expect(second.total).toBe(3);
    expect(second.hasMore).toBe(false);

    const home = success(ctx.tools.listPosts.execute({ sort: "home", pageSize: 1 }, ctx.runtime));
    expect(home.items[0]!.slug).toBe("guide-old");

    const response = await ctx.app.request("/api/public/posts?sort=latest&page=1&pageSize=2");
    const api = (await response.json()) as { items: Array<{ slug: string }> };
    expect(api.items.map((post: { slug: string }) => post.slug)).toEqual(
      latest.items.map((post) => post.slug),
    );
  });

  test("文章工具按北京时间返回发布日期和修改时间，公开接口保留 UTC", async () => {
    const ctx = await context();
    const tags = [{ name: "blog" }];
    await ctx.write.createPublished(postInput({
      slug: "before-midnight", title: "跨年前", tags,
      date: "2026-12-31T15:59:59.999Z", lastMod: "2026-12-31T17:30:00.123Z",
    }));
    await ctx.write.createPublished(postInput({
      slug: "midnight", title: "跨年时", tags, date: "2026-12-31T16:00:00.000Z",
    }));

    const latest = success(ctx.tools.listPosts.execute({ sort: "latest" }, ctx.runtime));
    const byTag = success(ctx.tools.searchPostsByTag.execute({ tag: "blog" }, ctx.runtime));
    const search = success(ctx.tools.searchPosts.execute({ query: "跨年" }, ctx.runtime));
    for (const page of [latest, byTag, search]) {
      expect(page.items).toMatchObject([
        { slug: "midnight", date: "2027-01-01T00:00:00.000+08:00", lastMod: null },
        { slug: "before-midnight", date: "2026-12-31T23:59:59.999+08:00", lastMod: "2027-01-01T01:30:00.123+08:00" },
      ]);
    }

    const response = await ctx.app.request("/api/public/posts?sort=latest");
    expect(await response.json()).toMatchObject({ items: [
      { slug: "midnight", date: "2026-12-31T16:00:00.000Z", lastMod: null },
      { slug: "before-midnight", date: "2026-12-31T15:59:59.999Z", lastMod: "2026-12-31T17:30:00.123Z" },
    ] });
  });

  test("Q02: list_tags and exact VIDEO/internal filters use associations only", async () => {
    const ctx = await context(true);
    const tags = success(ctx.tools.listTags.execute({}, ctx.runtime));
    expect(tags.items.map((tag) => [tag.slug, tag.postCount, tag.url])).toEqual([
      ["blog", 2, "/tags/blog"],
      ["video", 1, "/tags/video"],
    ]);

    const video = success(ctx.tools.searchPostsByTag.execute({ tag: " VIDEO " }, ctx.runtime));
    expect(video.items.map((post) => post.slug)).toEqual(["video-note"]);
    expect(video.total).toBe(1);

    const internal = success(ctx.tools.searchPostsByTag.execute({ tag: "internal" }, ctx.runtime));
    expect(internal.items).toEqual([]);
    expect(internal.total).toBe(0);
    expect(internal.hasMore).toBe(false);
  });

  test("Q03: search returns literal match offsets and reaches bvid at the article end", async () => {
    const ctx = await context(true);
    const all = success(ctx.tools.searchPosts.execute({ query: "bvid" }, ctx.runtime));
    expect(all.items.map((post) => post.slug)).toEqual(["new-note", "video-note"]);

    const content = success(ctx.tools.searchPosts.execute({
      query: "bvid",
      scope: "content",
      tag: "blog",
    }, ctx.runtime));
    expect(content.items.map((post) => post.slug)).toEqual(["video-note"]);
    const hit = content.items[0]!;
    expect(hit.matchOffset).toBeGreaterThan(5000);
    expect(hit.snippet.length).toBeLessThanOrEqual(160);

    const offset = Math.max(0, hit.matchOffset! - 300);
    const read = success(ctx.tools.readPost.execute({
      slug: hit.slug,
      offset,
      limit: 500,
      version: hit.version,
    }, ctx.runtime));
    expect(read.text).toContain("嵌入 Bilibili 时，id 填 bvid。");
    expect(read.text).toContain("示例进度为 50%。");
    expect(read.nextOffset).toBeNull();

    expect(success(ctx.tools.searchPosts.execute({ query: "嵌入", scope: "content" }, ctx.runtime)).items[0]!.slug).toBe("video-note");
    expect(success(ctx.tools.searchPosts.execute({ query: "50%", scope: "content" }, ctx.runtime)).total).toBe(1);
    expect(success(ctx.tools.searchPosts.execute({ query: "_" }, ctx.runtime)).total).toBe(0);
    expect(success(ctx.tools.searchPosts.execute({ query: "\\" }, ctx.runtime)).total).toBe(0);
  });

  test("Q05: long reads continue by code point and reject stale versions", async () => {
    const ctx = await context(true);
    const first = success(ctx.tools.readPost.execute({ slug: "video-note", limit: 1000 }, ctx.runtime));
    expect(first.offset).toBe(0);
    expect(first.nextOffset).toBe(1000);
    expect(first.totalChars).toBeGreaterThan(5000);
    expect(Array.from(first.text).length).toBe(1000);

    const second = success(ctx.tools.readPost.execute({
      slug: first.slug,
      offset: first.nextOffset!,
      limit: 1000,
      version: first.version,
    }, ctx.runtime));
    expect(second.offset).toBe(1000);
    expect(second.version).toBe(first.version);
    expect(second.nextOffset).toBe(2000);

    const end = success(ctx.tools.readPost.execute({
      slug: first.slug,
      offset: first.totalChars,
      version: first.version,
    }, ctx.runtime));
    expect(end.text).toBe("");
    expect(end.nextOffset).toBeNull();
    expect(ctx.tools.readPost.execute({ slug: first.slug, offset: first.totalChars + 1 }, ctx.runtime)).toMatchObject({
      code: "INVALID_ARGUMENT",
      retryable: false,
    });

    const current = ctx.repository.getPublicBySlug(first.slug)!;
    await ctx.write.editPost(current.id, inputFromPost(current, {
      contentMarkdown: current.contentMarkdown.replace("id 填 bvid", "id 填 newvid"),
    }), current.version);
    expect(ctx.tools.readPost.execute({
      slug: first.slug,
      offset: first.nextOffset!,
      version: first.version,
    }, ctx.runtime)).toMatchObject({ code: "STALE_VERSION", retryable: true });

    const fresh = success(ctx.tools.readPost.execute({ slug: first.slug, offset: first.totalChars - 500 }, ctx.runtime));
    expect(fresh.version).toBe(current.version + 1);
    expect(fresh.text).toContain("newvid");
    expect(fresh.text).not.toContain("id 填 bvid");
  });

  test("Q06 and Q08: private, withdrawn and deleted posts cannot be read by tools", async () => {
    const ctx = await context(true);
    for (const slug of ["hidden-note", "removed-note"]) {
      const result = ctx.tools.readPost.execute({ slug }, ctx.runtime);
      expect(result).toMatchObject({ code: "NOT_FOUND", retryable: false });
      expect(JSON.stringify(result)).not.toContain("雾蓝草稿");
      expect(JSON.stringify(result)).not.toContain("灰紫撤回");
    }

    const current = ctx.repository.getPublicBySlug("video-note")!;
    const withdrawn = ctx.write.unpublishPost(current.id, current.version);
    expect(withdrawn.status).toBe("draft");
    expect(ctx.tools.readPost.execute({ slug: "video-note" }, ctx.runtime)).toMatchObject({ code: "NOT_FOUND" });
    expect(success(ctx.tools.searchPosts.execute({ query: "bvid", scope: "content" }, ctx.runtime)).total).toBe(0);
    const response = await ctx.app.request("/api/public/posts/video-note");
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("id 填 bvid");
  });

  test("Q09: malformed parameters and forged context are rejected", async () => {
    const ctx = await context(true);
    const invalid = [
      () => ctx.tools.listPosts.execute({ page: 0 }, ctx.runtime),
      () => ctx.tools.listPosts.execute({ page: 101 }, ctx.runtime),
      () => ctx.tools.listTags.execute({ pageSize: 11 }, ctx.runtime),
      () => ctx.tools.searchPosts.execute({ query: "   " }, ctx.runtime),
      () => ctx.tools.searchPosts.execute({ query: "ok", pageSize: "5" } as never, ctx.runtime),
      () => ctx.tools.readPost.execute({ slug: "../video-note" }, ctx.runtime),
      () => ctx.tools.readPost.execute({ slug: "video-note", offset: -1 }, ctx.runtime),
      () => ctx.tools.readPost.execute({ slug: "video-note", limit: 4001 }, ctx.runtime),
      () => ctx.tools.listPosts.execute({ context: { result: "forged" } } as never, ctx.runtime),
    ];
    for (const call of invalid) {
      expect(call()).toMatchObject({ code: "INVALID_ARGUMENT", retryable: false });
    }

    const emptyPage = success(ctx.tools.listPosts.execute({ page: 100, pageSize: 2 }, ctx.runtime));
    expect(emptyPage.items).toEqual([]);
    expect(emptyPage.total).toBe(3);
    expect(emptyPage.hasMore).toBe(false);
  });

  test("Q09: database failures are temporary failures, not empty results", async () => {
    const ctx = await context(true);
    ctx.database.close();
    expect(ctx.tools.listPosts.execute({}, ctx.runtime)).toMatchObject({
      code: "TEMPORARY_FAILURE",
      retryable: true,
    });
    expect(ctx.tools.searchPosts.execute({ query: "bvid" }, ctx.runtime)).toMatchObject({
      code: "TEMPORARY_FAILURE",
      retryable: true,
    });
  });
});
