import type { ToolFailure } from "../src/services/agents";
import { createTestContext } from "./helpers";

function success<Result extends object>(result: Result | ToolFailure): Result {
  if ("code" in result) throw new Error(`${result.code}: ${result.message}`);
  return result;
}

function check(equal: boolean, message: string): void {
  if (!equal) throw new Error(`Public API comparison failed: ${message}`);
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

const ctx = await createTestContext(true);
try {
  const demonstrations: unknown[] = [];

  const listInput = { pageSize: 2, sort: "latest" } as const;
  const list = success(ctx.tools.listPosts.execute(listInput, ctx.runtime));
  const listApiPath = "/api/public/posts?page=1&pageSize=2&sort=latest";
  const listApi = await (await ctx.app.request(listApiPath)).json() as {
    items: Array<{ slug: string }>;
    total: number;
    hasMore: boolean;
  };
  check(same(list.items.map((post) => post.slug), listApi.items.map((post) => post.slug)), "list_posts slugs");
  check(list.total === listApi.total && list.hasMore === listApi.hasMore, "list_posts pagination");
  demonstrations.push({
    tool: "list_posts",
    input: listInput,
    output: {
      items: list.items.map(({ slug, title, version }) => ({ slug, title, version })),
      total: list.total,
      hasMore: list.hasMore,
    },
    publicApi: { path: listApiPath, matched: true },
  });

  const tagsInput = {};
  const tags = success(ctx.tools.listTags.execute(tagsInput, ctx.runtime));
  const tagsApiPath = "/api/public/tags?page=1&pageSize=5";
  const tagsApi = await (await ctx.app.request(tagsApiPath)).json() as {
    items: Array<{ slug: string; postCount: number }>;
    total: number;
  };
  check(same(
    tags.items.map(({ slug, postCount }) => ({ slug, postCount })),
    tagsApi.items.map(({ slug, postCount }) => ({ slug, postCount })),
  ), "list_tags items");
  check(tags.total === tagsApi.total, "list_tags total");
  demonstrations.push({
    tool: "list_tags",
    input: tagsInput,
    output: {
      items: tags.items.map(({ name, slug, postCount }) => ({ name, slug, postCount })),
      total: tags.total,
    },
    publicApi: { path: tagsApiPath, matched: true },
  });

  const tagInput = { tag: "VIDEO" };
  const tagged = success(ctx.tools.searchPostsByTag.execute(tagInput, ctx.runtime));
  const tagApiPath = "/api/public/posts?tag=VIDEO&sort=latest&page=1&pageSize=5";
  const tagApi = await (await ctx.app.request(tagApiPath)).json() as {
    items: Array<{ slug: string }>;
    total: number;
  };
  check(same(tagged.items.map((post) => post.slug), tagApi.items.map((post) => post.slug)), "tag slugs");
  check(tagged.total === tagApi.total, "tag total");
  demonstrations.push({
    tool: "search_posts_by_tag",
    input: tagInput,
    output: {
      items: tagged.items.map(({ slug, title, version }) => ({ slug, title, version })),
      total: tagged.total,
    },
    publicApi: { path: tagApiPath, matched: true },
  });

  const searchInput = { query: "bvid", scope: "content", tag: "blog" } as const;
  const searched = success(ctx.tools.searchPosts.execute(searchInput, ctx.runtime));
  const searchApiPath = "/api/public/search?query=bvid&scope=content&tag=blog&page=1&pageSize=5";
  const searchApi = await (await ctx.app.request(searchApiPath)).json() as {
    items: Array<{ slug: string; matchOffset: number | null; snippet: string }>;
    total: number;
  };
  check(same(
    searched.items.map(({ slug, matchOffset, snippet }) => ({ slug, matchOffset, snippet })),
    searchApi.items.map(({ slug, matchOffset, snippet }) => ({ slug, matchOffset, snippet })),
  ), "search hits");
  check(searched.total === searchApi.total, "search total");
  const hit = searched.items[0];
  if (!hit || hit.matchOffset === null) throw new Error("Expected a content match.");
  demonstrations.push({
    tool: "search_posts",
    input: searchInput,
    output: {
      items: searched.items.map(({ slug, matchedFields, matchOffset, snippet, version }) => ({
        slug,
        matchedFields,
        matchOffset,
        snippet,
        version,
      })),
      total: searched.total,
    },
    publicApi: { path: searchApiPath, matched: true },
  });

  const readInput = {
    slug: hit.slug,
    offset: Math.max(0, hit.matchOffset - 300),
    limit: 500,
    version: hit.version,
  };
  const read = success(ctx.tools.readPost.execute(readInput, ctx.runtime));
  const readApiPath = `/api/public/posts/${encodeURIComponent(hit.slug)}`;
  const readApiResponse = await ctx.app.request(readApiPath);
  const readApi = await readApiResponse.json() as {
    slug: string;
    title: string;
    version: number;
    contentHtml: string;
  };
  check(readApiResponse.status === 200, "read_post status");
  check(read.slug === readApi.slug && read.title === readApi.title && read.version === readApi.version, "read_post metadata");
  check(read.text.includes("id 填 bvid") && readApi.contentHtml.includes("id 填 bvid"), "read_post bvid");
  demonstrations.push({
    tool: "read_post",
    input: readInput,
    output: {
      slug: read.slug,
      offset: read.offset,
      totalChars: read.totalChars,
      nextOffset: read.nextOffset,
      textTail: Array.from(read.text).slice(-120).join(""),
      containsBvid: read.text.includes("id 填 bvid"),
      containsLiteral50Percent: read.text.includes("50%"),
    },
    publicApi: { path: readApiPath, matched: true },
  });

  console.log(JSON.stringify({ demonstrations }, null, 2));
} finally {
  ctx.cleanup();
}
