import { afterEach, describe, expect, test } from "bun:test";
import { createTestContext, postInput, type TestContext } from "./helpers";
import { seedSiteSamples } from "./site-fixtures";
import { renderMarkdown } from "../src/services/markdown";

const contexts: TestContext[] = [];
async function context(samples = false) { const ctx = await createTestContext(samples); contexts.push(ctx); return ctx; }
afterEach(() => { contexts.splice(0).forEach((ctx) => ctx.cleanup()); });

describe("public site storage and feeds", () => {
  test("upgrading site content and versions preserves posts", async () => {
    const ctx = await context(true);
    for (const table of ["pages", "projects", "friends", "public_settings"]) ctx.database.query(`DROP TABLE ${table};`).run();
    const currentVersion = ctx.database.getMigrationVersion();
    ctx.database.query("DELETE FROM schema_migrations WHERE version IN (3,7);").run();
    expect(ctx.database.runMigrations()).toEqual({ currentVersion, applied: [3,7] });
    expect(ctx.query.listPosts({ page: 1, pageSize: 10, sort: "latest" }).total).toBe(3);
  });
  test("empty independent content is null or empty and writes stay private", async () => {
    const ctx = await context();
    expect((await ctx.app.request("/api/public/pages/about")).status).toBe(200);
    expect(await (await ctx.app.request("/api/public/pages/about")).json()).toEqual({ page: null });
    expect(await (await ctx.app.request("/api/public/projects")).json()).toEqual({ items: [] });
    expect(await (await ctx.app.request("/api/public/friends")).json()).toEqual({ items: [] });
    expect((await ctx.app.request("/api/public/settings", { method: "POST", body: "{}" })).status).toBeGreaterThanOrEqual(400);
  });
  test("default avatar fills empty settings and preserves a custom avatar", async () => {
    const ctx = await context();
    const initial = ctx.site.getSettings();
    expect(initial.avatar).toBe("/images/hanbing.jpg");
    ctx.siteImport.saveSettings({ ...initial, avatar: null });
    expect(ctx.site.getSettings().avatar).toBe("/images/hanbing.jpg");
    ctx.siteImport.saveSettings({ ...initial, avatar: "/images/custom.webp" });
    expect(ctx.site.getSettings().avatar).toBe("/images/custom.webp");
  });
  test("independent imports are idempotent and only visible links are returned", async () => {
    const ctx = await context();
    await seedSiteSamples(ctx.write, ctx.siteImport);
    await ctx.siteImport.importAbout({ title: "关于本站", contentMarkdown: "## 关于本站\n\n这里记录公开的自述。\n\n## 关于作者\n\n一位喜欢写作的作者。\n\n## 致谢\n\n感谢每一位读者。" });
    ctx.siteImport.importLinks("projects", [{ title: "公开项目", link: "https://example.com/project", sortOrder: 10 }]);
    ctx.siteImport.importLinks("friends", [{ title: "示例朋友", link: "https://example.com/friend", sortOrder: 5 }]);
    expect(ctx.site.listProjects().map((item) => item.title)).toEqual(["公开项目"]);
    expect(ctx.site.listFriends().map((item) => item.title)).toEqual(["示例朋友"]);
    expect(ctx.site.getAbout()?.contentHtml).toContain("关于作者");
    ctx.database.query("UPDATE friends SET visible=1, deleted_at='2026-12-13' WHERE title='隐藏朋友';").run();
    expect(ctx.site.listFriends().some((item) => item.title === "隐藏朋友")).toBe(false);
  });
  test("public search and feeds use filtered data before counting", async () => {
    const ctx = await context();
    await seedSiteSamples(ctx.write, ctx.siteImport);
    const rss = await (await ctx.app.request("/rss.xml")).text();
    const sitemap = await (await ctx.app.request("/sitemap.xml")).text();
    expect(rss).toContain("<language>zh-CN</language>");
    expect(rss).toContain("markdown-sample");
    expect(rss).not.toContain("hidden-note");
    expect(sitemap).toContain("http://localhost/page/2");
    expect(sitemap).toContain("/tags/typography");
    expect(await (await ctx.app.request("/sitemap-index.xml")).text()).toContain("<sitemapindex");
    expect(await (await ctx.app.request("/robots.txt")).text()).toContain("Sitemap: http://localhost/sitemap-index.xml");
    const settings = ctx.site.getSettings();
    ctx.siteImport.saveSettings({ ...settings, pageSize: 5, language: "en-US" });
    expect(await (await ctx.app.request("/rss.xml")).text()).toContain("<language>en-US</language>");
    const paged = await (await ctx.app.request("/sitemap.xml")).text();
    expect(paged).toContain("http://localhost/page/4");
    expect(paged).not.toContain("http://localhost/page/5");
    ctx.siteImport.saveSettings({ ...ctx.site.getSettings(), pageSize: 50 });
    expect(await (await ctx.app.request("/sitemap.xml")).text()).not.toContain("http://localhost/page/2");
  });
});

describe("stage three Markdown", () => {
  test("renders headings, code, math, figures, tables and only safe embeds", async () => {
    const ctx = await context();
    const post = await ctx.write.createPublished(postInput({ slug: "safe-format", contentMarkdown: (await import("./site-fixtures")).richMarkdown }));
    expect(post.contentHtml).toContain('class="code-block"');
    expect(post.contentHtml).toContain('class="lang-tag">ts</span>');
    expect(post.contentHtml).toContain("--shiki-dark");
    expect(post.contentHtml).toContain('class="table-wrapper"');
    expect(post.contentHtml).toContain("<figure");
    expect(post.contentHtml).toContain("<figcaption>示例图注</figcaption>");
    expect(post.contentHtml).toContain("loading=\"lazy\"");
    expect(post.contentHtml).toContain('class="spoiler"');
    expect(post.contentHtml).toContain("player.bilibili.com");
    expect(post.contentHtml).toContain("youtube-nocookie.com");
    const withReferrerPolicy: { src: string | null; policy: string | null }[] = [];
    new HTMLRewriter().on("iframe[referrerpolicy]", {
      element(tag) {
        withReferrerPolicy.push({ src: tag.getAttribute("src"), policy: tag.getAttribute("referrerpolicy") });
      },
    }).transform(post.contentHtml);
    expect(withReferrerPolicy).toHaveLength(1);
    expect(withReferrerPolicy[0]?.src).toContain("youtube-nocookie.com");
    expect(withReferrerPolicy[0]?.policy).toBe("strict-origin");
    expect(post.contentHtml).toContain("codepen.io/example/embed/abcdef");
    expect(post.contentHtml).not.toContain("evil.example");
    expect(post.contentHtml).not.toContain("<script");
    expect(ctx.query.getPost("safe-format").headings.length).toBeGreaterThanOrEqual(5);
    const invalid = await renderMarkdown('::youtube{id="javascript:bad"}\n\n::bilibili\n\n||safe||');
    expect(invalid.html).not.toContain("iframe");
    expect(invalid.html).toContain('title="你知道的太多了"');
  });
});
