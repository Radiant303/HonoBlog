import type { PublicSiteSettings } from "../common/site";
import { removeSuffix } from "../utils/text";
import type { PostQueryService } from "./posts/query";
import type { SiteQueryService } from "./site";

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

export function siteOrigin(settings: PublicSiteSettings, requestOrigin: string): string {
  return removeSuffix(settings.url ?? requestOrigin, "/");
}

function url(origin: string, path: string): string {
  return `${origin}${path.split("/").map((part) => encodeURIComponent(part)).join("/")}`;
}

function allPosts(posts: PostQueryService, sort: "home" | "latest") {
  const first = posts.listPosts({ page: 1, pageSize: 50, sort });
  const items = [...first.items];
  for (let page = 2; items.length < first.total; page++) {
    items.push(...posts.listPosts({ page, pageSize: 50, sort }).items);
  }
  return { items, total: first.total };
}

export function renderRss(posts: PostQueryService, site: SiteQueryService, requestOrigin: string): string {
  const settings = site.getSettings();
  const origin = siteOrigin(settings, requestOrigin);
  const items = allPosts(posts, "home").items.map((post) => `<item>
    <title>${escapeXml(post.title)}</title><link>${escapeXml(url(origin, post.url))}</link>
    <guid isPermaLink="true">${escapeXml(url(origin, post.url))}</guid>
    <pubDate>${new Date(post.date).toUTCString()}</pubDate>
    <description>${escapeXml(post.summary ?? "")}</description></item>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>
    <title>${escapeXml(settings.title)}</title><link>${escapeXml(origin)}</link>
    <description>${escapeXml(settings.description)}</description><language>${settings.language === "en-US" ? "en-US" : "zh-CN"}</language>
    ${items}</channel></rss>`;
}

export function renderSitemap(posts: PostQueryService, site: SiteQueryService, requestOrigin: string): string {
  const settings = site.getSettings();
  const origin = siteOrigin(settings, requestOrigin);
  const { items, total } = allPosts(posts, "home");
  const paths = ["/", "/archives", "/tags", "/projects", "/about", "/friends"];
  for (let page = 2; page <= Math.ceil(total / settings.pageSize); page++) paths.push(`/page/${page}`);
  items.forEach((post) => paths.push(post.url));
  for (const kind of ["tags", "categories"] as const) {
    const taxonomies = posts.listTaxonomies(kind, { page: 1, pageSize: 50 });
    for (let page = 2; taxonomies.items.length < taxonomies.total; page++) {
      taxonomies.items.push(...posts.listTaxonomies(kind, { page, pageSize: 50 }).items);
    }
    taxonomies.items.forEach((item) => paths.push(item.url));
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    ${paths.map((path) => `<url><loc>${escapeXml(url(origin, path))}</loc></url>`).join("\n")}
    </urlset>`;
}

export function renderSitemapIndex(site: SiteQueryService, requestOrigin: string): string {
  const origin = siteOrigin(site.getSettings(), requestOrigin);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${escapeXml(url(origin, "/sitemap.xml"))}</loc></sitemap></sitemapindex>`;
}

export function renderRobots(site: SiteQueryService, requestOrigin: string): string {
  const origin = siteOrigin(site.getSettings(), requestOrigin);
  return `User-agent: *\nAllow: /\nDisallow: /_astro/\nDisallow: /fonts/\nDisallow: /api/\nSitemap: ${url(origin, "/sitemap-index.xml")}\n`;
}
