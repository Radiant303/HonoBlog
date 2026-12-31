import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { createServer, type ViteDevServer } from "vite";
import { createApp, type SiteRenderContext } from "../src/app";
import { createTestContext, type TestContext } from "./helpers";
import { seedSiteSamples } from "./site-fixtures";

let ctx: TestContext, vite: ViteDevServer, app: ReturnType<typeof createApp>;
beforeAll(async () => {
  ctx = await createTestContext();
  await seedSiteSamples(ctx.write, ctx.siteImport);
  vite = await createServer({ root: resolve("../frontend"), appType: "custom", logLevel: "error", server: { middlewareMode: true, watch: null } });
  const renderer = await vite.ssrLoadModule("/src/entry-server.ts") as { renderSitePage(context: SiteRenderContext & { development: boolean }): Promise<{ html: string; status: number }> };
  app = createApp({ healthService: ctx.app ? new (await import("../src/services")).HealthService(ctx.database) : undefined!,
    postQueryService: ctx.query, siteQueryService: ctx.site,
    renderSite: (context) => renderer.renderSitePage({ ...context, development: true }) });
});
afterAll(async () => { await vite?.close(); ctx?.cleanup(); });
async function page(path: string) { const response = await app.request(path); return { response, html: await response.text() }; }

describe("public first-screen HTML", () => {
  test("concurrent renders isolate interface language and keep author content", async () => {
    const english = await createTestContext(false, true);
    try {
      english.siteImport.saveSettings({ ...english.site.getSettings(), language: "en-US", title: "我的博客" });
      const renderer = await vite.ssrLoadModule("/src/entry-server.ts");
      const render = (url: string) => renderer.renderSitePage({
        url, origin: "http://localhost", posts: ctx.query, site: english.site, development: true,
      });
      const [home, chinese, archives, post, missing] = await Promise.all([
        render("/"), page("/"), render("/archives"), render("/posts/markdown-sample"), render("/missing"),
      ]);
      expect(home.html).toContain('<html lang="en-US"');
      expect(home.html).toContain("Latest posts");
      expect(home.html).toContain('aria-label="Search posts"');
      expect(home.html).not.toContain("最新发布");
      expect(chinese.html).toContain('<html lang="zh-CN"');
      expect(chinese.html).toContain("最新发布");
      expect(chinese.html).not.toContain("Latest posts");
      expect(archives.html).toContain("<title>Archives - 我的博客</title>");
      expect(archives.html).toContain("Browse all public posts by date.");
      expect(post.html).toContain("Markdown 排版示例");
      expect(post.html).toContain("Table of contents");
      expect(missing.status).toBe(404);
      expect(missing.html).toContain("Take me home");
    } finally { english.cleanup(); }
  });
  test("static assets never replace SSR with the empty SPA shell", async () => {
    writeFileSync(join(ctx.directory, "index.html"), "<html><body>client-only</body></html>");
    writeFileSync(join(ctx.directory, "favicon.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>");
    const renderer = await vite.ssrLoadModule("/src/entry-server.ts") as { renderSitePage(context: SiteRenderContext & { development: boolean }): Promise<{ html: string; status: number }> };
    const builtApp = createApp({ healthService: new (await import("../src/services")).HealthService(ctx.database),
      postQueryService: ctx.query, siteQueryService: ctx.site, frontendDist: ctx.directory,
      renderSite: (context) => renderer.renderSitePage({ ...context, development: true }) });
    const home = await builtApp.request("/");
    expect(home.status).toBe(200);
    const html = await home.text();
    expect(html).toContain("最新发布");
    expect(html).not.toContain("client-only");
    expect((await builtApp.request("/favicon.svg")).status).toBe(200);
    expect((await builtApp.request("/index.html")).status).toBe(404);
  });
  test("home pagination uses full numeric sticky ordering and removes Hero on later pages", async () => {
    const home = await page("/");
    expect(home.response.status).toBe(200);
    expect(home.html.split('<a class="post-card"').length - 1).toBe(10);
    expect(home.html.indexOf("分页文章 03")).toBeLessThan(home.html.indexOf("分页文章 02"));
    expect(home.html).toContain('class="hero"');
    expect(home.html).toContain('A static blog template built with Hono and Vue.');
    expect(home.html).toContain('<meta name="description"');
    expect(home.html).not.toContain('<meta name="keywords"');
    const second = await page("/page/2");
    expect(second.response.status).toBe(200);
    expect(second.html).not.toContain('class="hero"');
    expect(second.html.split('<a class="post-card"').length - 1).toBe(7);
    expect((await page("/page/999")).response.status).toBe(404);
  });
  test("all ten page types and public empty states are served from real data", async () => {
    for (const [path, expected] of [["/archives", "年的第"], ["/tags", "排版"], ["/tags/typography", "Markdown 排版示例"], ["/categories/guide", "Markdown 排版示例"], ["/projects", "公开项目"], ["/about", "一位喜欢写作的作者"], ["/friends", "示例朋友"]] as const) {
      const result = await page(path); expect(result.response.status).toBe(200); expect(result.html).toContain(expected);
    }
    expect((await page("/projects")).html).not.toContain("隐藏项目");
    expect((await page("/friends")).html).toContain('data-comment-path="/friends"');
    expect((await page("/about")).html).not.toContain('data-comment-path="/about"');
  });
  test("empty database produces readable page-level empty states without hydration", async () => {
    const empty = await createTestContext();
    const renderer = await vite.ssrLoadModule("/src/entry-server.ts") as { renderSitePage(context: SiteRenderContext & { development: boolean }): Promise<{ html: string; status: number }> };
    const emptyApp = createApp({ healthService: new (await import("../src/services")).HealthService(empty.database),
      postQueryService: empty.query, siteQueryService: empty.site,
      renderSite: (context) => renderer.renderSitePage({ ...context, development: true }) });
    try {
      for (const path of ["/", "/archives", "/tags", "/projects", "/about", "/friends"]) {
        const response = await emptyApp.request(path);
        const html = await response.text();
        expect(response.status).toBe(200);
        const emptyMarkers = ["empty-state", "暂无", "没有", "等待"];
        expect(emptyMarkers.some(marker => html.includes(marker))).toBe(true);
        if (path === "/") {
          expect(html).toContain('src="/images/hanbing.jpg"');
          expect(html).toContain('<link rel="icon" type="image/jpeg" href="/images/hanbing.jpg">');
        }
      }
    } finally { empty.cleanup(); }
  });
  test("article HTML has readable content, local anchors, metadata and canonical URL", async () => {
    const { response, html } = await page("/posts/markdown-sample");
    expect(response.status).toBe(200);
    expect(html).toContain('id="markdown-wrapper"');
    expect(html).toContain('class="code-block"');
    expect(html).toContain("player.bilibili.com");
    expect(html).not.toContain("evil.example");
    expect(html).toContain('<link rel="canonical" href="http://localhost/posts/markdown-sample">');
    expect(html).toContain('href="http://localhost/rss.xml"');
    expect(html).toContain('data-post-slug="markdown-sample"');
    expect((await page("/posts/expired-sample")).html).toContain("部分内容可能已经过时");
    expect((await page("/posts/markdown-sample")).html).toContain("下一篇");
    expect((await page("/posts/expired-sample")).html).toContain("上一篇");
  });
  test("private taxonomies and invalid URLs return a real 404 without normal navigation", async () => {
    for (const path of ["/tags/private-typography", "/categories/missing", "/posts/hidden-note", "/not-a-page"]) {
      const { response, html } = await page(path); expect(response.status).toBe(404);
      expect(html).toContain("Not Found"); expect(html).not.toContain('class="site-header"');
      expect(html).toContain('data-ai-mount');
    }
  });
  test("withdrawal immediately removes detail, search, counts, RSS and sitemap", async () => {
    const target = ctx.repository.getPublicBySlug("markdown-sample")!;
    const before = await (await ctx.app.request("/api/public/search?query=Markdown")).json() as { total: number };
    expect(before.total).toBeGreaterThan(0);
    expect((await page("/tags/typography")).response.status).toBe(200);
    ctx.write.unpublishPost(target.id, target.version);
    expect((await page("/posts/markdown-sample")).response.status).toBe(404);
    expect((await page("/posts/markdown-sample")).html).not.toContain("player.bilibili.com");
    expect(await (await ctx.app.request("/api/public/search?query=Markdown")).json()).toMatchObject({ total: 0, items: [] });
    expect((await page("/tags/typography")).response.status).toBe(404);
    expect((await page("/rss.xml")).html).not.toContain("markdown-sample");
    expect((await page("/sitemap.xml")).html).not.toContain("markdown-sample");
    expect((await page("/")).html).not.toContain('href="/posts/markdown-sample"');
    expect(await ctx.tools.readPost.execute({ slug: "markdown-sample" }, ctx.runtime)).toMatchObject({ code: "NOT_FOUND" });
  });
});
