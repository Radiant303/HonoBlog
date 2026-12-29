// @vitest-environment node
import { expect, test, vi } from "vitest";
import { createBrowserQueries, createRemoteQueries, HttpError, loadSitePage, requestJson } from "../src/api/public";
import type { Paged, Post, PostDetail, SiteSettings } from "../src/common/types";
import { renderSitePage } from "../src/entry-server";

const settings: SiteSettings = {
  title: "博客", description: "", url: null, author: "作者", avatar: null, footer: "",
  startTime: "2024-01-01", social: [], heroName: "", heroBio: "", heroDescription: "", heroQuote: "",
  hitokoto: false, reward: { alipay: null, wechat: null }, friendsApplication: "", pageSize: 12,
};
function post(slug: string): Post {
  return { slug, title: slug, url: `/posts/${slug}`, date: "2025-01-01", lastMod: null, summary: null,
    cover: null, sticky: 0, comments: false, wordCount: 10, readingMinutes: 1, version: 1, tags: [], categories: [] };
}
function paged<T>(items: T[], page = 1, pageSize = 50, total = items.length): Paged<T> {
  return { items, page, pageSize, total, hasMore: page * pageSize < total };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test.each([
  ["浏览器", createBrowserQueries()],
  ["服务端", createRemoteQueries("https://blog.example")],
] as const)("%s 区分无效 JSON 和 HTTP 错误，并保留请求标识", async (_, { site }) => {
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("<html>", { headers: { "x-request-id": "invalid" } }))
    .mockResolvedValueOnce(new Response("暂时无法访问", { status: 503, headers: { "x-request-id": "unavailable" } }))
    .mockResolvedValueOnce(Response.json({ code: "OFFLINE", message: "维护中", requestId: "offline" }, { status: 503 }));
  try {
    await expect(site.getSettings()).rejects.toMatchObject({
      status: 200, code: "INVALID_RESPONSE", message: "无法读取服务器返回的数据，请稍后重试。", requestId: "invalid",
    });
    await expect(site.getSettings()).rejects.toMatchObject({ status: 503, code: "REQUEST_FAILED", requestId: "unavailable" });
    await expect(site.getSettings()).rejects.toMatchObject({ status: 503, code: "OFFLINE", message: "维护中", requestId: "offline" });
  } finally {
    fetchMock.mockRestore();
  }
});

test("解析公开接口响应时取消请求，保留原始取消原因", async () => {
  const controller = new AbortController();
  const response = new Response();
  vi.spyOn(response, "json").mockImplementation(async () => {
    controller.abort();
    throw new SyntaxError("响应不完整");
  });
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
  try {
    const result = requestJson("/api/public/settings", controller.signal);
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
  } finally {
    fetchMock.mockRestore();
  }
});

test("首屏设置未返回时已读取正文与文章列表，首屏内嵌主题且不重复读取列表", async () => {
  const { posts, site } = createBrowserQueries();
  const config = deferred<SiteSettings>();
  const detail = deferred<PostDetail>();
  site.getSettings = () => config.promise;
  const get = vi.spyOn(posts, "getPost").mockReturnValue(detail.promise);
  const list = vi.spyOn(posts, "listPosts").mockReturnValue(paged([post("a"), post("b"), post("c")]));
  const result = renderSitePage({ url: "/posts/b", origin: "http://localhost", posts, site, development: true });
  expect(get).toHaveBeenCalledWith("b");
  expect(list).toHaveBeenCalledTimes(1);
  detail.resolve({ ...post("b"), contentHtml: "<p>文章正文</p>", headings: [] });
  config.resolve(settings);
  const { status, html } = await result;
  expect(status).toBe(200);
  expect(html).toContain("<p>文章正文</p>");
  expect(html).toContain("上一篇：a");
  expect(html).toContain("下一篇：c");
  expect(html).toContain('"totalWords":30');
  expect(html).toContain("blog-theme");
  expect(html).not.toContain('src="/theme.js"');
  expect(list).toHaveBeenCalledTimes(1);
});

test("首页仅展示用的文章列表等待最新 pageSize，标签、分类和统计先加载", async () => {
  const { posts, site } = createBrowserQueries();
  const config = deferred<SiteSettings>();
  const list = vi.spyOn(posts, "listPosts").mockImplementation(({ page, pageSize }) => paged([], page, pageSize));
  const taxonomy = vi.spyOn(posts, "listTaxonomies").mockReturnValue(paged([]));
  const result = loadSitePage("/", posts, site, config.promise);
  expect(taxonomy.mock.calls.map(([kind]) => kind)).toEqual(["tags", "categories"]);
  expect(list.mock.calls.map(([query]) => query.sort)).toEqual(["latest"]);
  config.resolve(settings);
  await expect(result).resolves.toMatchObject({ kind: "home", title: "博客", posts: { pageSize: 12 } });
  expect(list).toHaveBeenLastCalledWith({ page: 1, pageSize: 12, sort: "home" });
});

test("后续页分批并发，乱序返回仍按页码合并，数据减少时不会无限翻页", async () => {
  const { posts, site } = createBrowserQueries();
  const second = deferred<Paged<Post>>();
  const list = vi.spyOn(posts, "listPosts").mockImplementation(({ page }) => {
    if (page === 2) return second.promise;
    return paged(page === 6 ? [] : [post(String(page))], page, 1, 6);
  });
  const result = loadSitePage("/archives", posts, site, settings);
  await Promise.resolve();
  expect(list.mock.calls.map(([query]) => query.page)).toEqual([1, 2, 3, 4, 5]);
  second.resolve(paged([post("2")], 2, 1, 6));
  await expect(result).resolves.toMatchObject({
    kind: "archives", totalWords: 50, posts: ["1", "2", "3", "4", "5"].map(post),
  });
  expect(list).toHaveBeenCalledTimes(6);
});

test.each(["tags", "categories"] as const)("%s 详情复用全站列表并保留全站总字数", async kind => {
  const { posts, site } = createBrowserQueries();
  const item = { slug: "vue", name: "Vue.js", url: `/${kind}/vue`, postCount: 1 };
  const match = { ...post("match"), [kind]: [item] };
  const list = vi.spyOn(posts, "listPosts").mockReturnValue(paged([post("other"), match]));
  vi.spyOn(posts, "listTaxonomies").mockReturnValue(paged([item]));
  const result = await loadSitePage(`/${kind}/Vue.js`, posts, site, settings);
  expect(result).toMatchObject({ kind: "taxonomy", posts: [match], totalWords: 20 });
  expect(list).toHaveBeenCalledTimes(1);
});

test("并发加载仍区分文章不存在和服务错误", async () => {
  const { posts, site } = createBrowserQueries();
  vi.spyOn(posts, "listPosts").mockReturnValue(paged([]));
  vi.spyOn(posts, "getPost").mockRejectedValueOnce(new HttpError(404, "NOT_FOUND", "未公开"))
    .mockRejectedValueOnce(new Error("服务异常"));
  await expect(loadSitePage("/posts/missing", posts, site, settings)).resolves.toMatchObject({ kind: "notfound" });
  await expect(loadSitePage("/posts/broken", posts, site, settings)).rejects.toThrow("服务异常");
});
