import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { renderToString } from "vue/server-renderer";
import { reactive } from "vue";
import { resolveLocale } from "./common/i18n";
import { createSiteApp } from "./create-site";
import { loadSitePage, withDefaultAvatar } from "./api/public";
import type { SiteContentQueries, SiteQueries, SiteState } from "./common/types";
import { defaultAvatarUrl } from "./common/site";
import { escapeAttribute, headFor } from "./utils/seo";
import { siteBaseUrl } from "./utils/sitePath";
import themeScript from "../public/theme.js?raw";

interface RenderContext {
  /** 当前请求路径，可包含查询串和片段，无默认值。 */
  url: string;
  /** 站点源地址，用于生成规范链接，无默认值。 */
  origin: string;
  /** 文章查询接口，无默认值。 */
  posts: SiteQueries;
  /** 站点内容查询接口，无默认值。 */
  site: SiteContentQueries;
  /** 是否为开发模式，省略时读取生产构建的 manifest 文件。 */
  development?: boolean;
}

/** Vite manifest 条目，字段名遵循第三方工具约定。 */
interface ManifestEntry {
  /** 构建产物文件路径。 */
  file: string;
  /** 该代码块关联的 CSS 文件列表，未声明时为 undefined。 */
  css?: string[];
  /** 静态导入的代码块键名列表，未声明时为 undefined。 */
  imports?: string[];
  /** 只有明确标记为 `true` 的代码块才能用作客户端入口。 */
  isEntry?: boolean;
}

// 共享组件的 CSS 可能被拆分到独立的 Vite 代码块，需要沿依赖链收集。
export function entryStyles(manifest: Record<string, ManifestEntry>, root: string) {
  const visited = new Set<string>();
  const files = new Set<string>();
  function collect(key: string): void {
    if (visited.has(key)) return;
    visited.add(key);
    const chunk = manifest[key];
    if (!chunk) return;
    chunk.imports?.forEach(collect);
    chunk.css?.forEach((file) => files.add(file));
  }
  collect(root);
  return [...files];
}

export async function renderSitePage(context: RenderContext): Promise<{ html: string; status: number }> {
  const pendingSettings = Promise.resolve(context.site.getSettings()).then(withDefaultAvatar);
  const [settings, page, manifestSource] = await Promise.all([
    pendingSettings,
    loadSitePage(context.url, context.posts, context.site, pendingSettings),
    context.development ? undefined : readFile(resolve(import.meta.dirname, "../client/.vite/manifest.json"), "utf8"),
  ]);
  const state = reactive<SiteState>({ path: context.url.split("?")[0] ?? "/", origin: context.origin, page, settings });
  const { app, router } = createSiteApp(state);
  await router.push(context.url);
  await router.isReady();
  const content = await renderToString(app);
  const meta = headFor(state);
  const safe = escapeAttribute;
  let styles = "";
  let scripts = "";
  if (manifestSource === undefined) {
    scripts = '<script type="module" src="/@vite/client"></script><script type="module" src="/src/entry-client.ts"></script>';
  } else {
    const manifest = JSON.parse(manifestSource) as Record<string, ManifestEntry>;
    const entry = manifest["index.html"];
    if (!entry?.isEntry) throw new Error("生产客户端入口未出现在 Vite manifest 中。");
    styles = entryStyles(manifest, "index.html").map((file) => `<link rel="stylesheet" href="/${safe(file)}">`).join("");
    scripts = `<script type="module" src="/${safe(entry.file)}"></script>`;
  }

  const status = page.kind === "notfound" ? 404 : 200;
  const language = resolveLocale(settings.language);
  const accent = safe(settings.accent ?? "random");
  const grayDays = settings.grayDays !== false;
  const reduceMotion = Boolean(settings.reduceMotion);
  const title = safe(meta.title);
  const description = safe(meta.description);
  const author = safe(meta.author);
  const canonical = safe(meta.canonical);
  const siteTitle = safe(settings.title);
  const robots = meta.noindex ? "noindex" : "index,follow";
  const openGraphType = page.kind === "post" ? "article" : "website";
  const twitterCard = meta.image ? "summary_large_image" : "summary";
  const feedBaseUrl = safe(siteBaseUrl(settings.url ?? state.origin));
  const image = meta.image ? `<meta property="og:image" content="${safe(meta.image)}"><meta property="twitter:image" content="${safe(meta.image)}">` : "";
  const json = JSON.stringify(state).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");

  // 主题要在首次绘制前生效，直接嵌入静态脚本，避免 HTML 解析等待额外的网络请求。
  const html = `<!doctype html><html lang="${language}" data-accent="${accent}" data-gray-days="${grayDays}" data-reduce-motion="${reduceMotion}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${title}</title><meta name="description" content="${description}"><meta name="author" content="${author}"><meta name="robots" content="${robots}"><link rel="canonical" href="${canonical}"><meta property="og:type" content="${openGraphType}"><meta property="og:site_name" content="${siteTitle}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}"><meta property="twitter:card" content="${twitterCard}"><meta property="twitter:title" content="${title}"><meta property="twitter:description" content="${description}">${image}<link rel="alternate" type="application/rss+xml" title="${siteTitle} RSS" href="${feedBaseUrl}/rss.xml"><link rel="sitemap" type="application/xml" href="${feedBaseUrl}/sitemap-index.xml"><link rel="icon" type="image/jpeg" href="${safe(defaultAvatarUrl)}"><script>${themeScript}</script>${styles}</head><body><div id="app">${content}</div><script id="__HONOBLOG_STATE__" type="application/json">${json}</script>${scripts}</body></html>`;
  return { status, html };
}
