import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { renderToString } from "vue/server-renderer";
import { reactive } from "vue";
import { createSiteApp } from "./create-site";
import { loadSitePage, withDefaultAvatar } from "./api/public";
import type { SiteContentQueries, SiteQueries, SiteState } from "./common/types";
import { escapeAttribute, headFor } from "./utils/seo";
import themeScript from "../public/theme.js?raw";

interface RenderContext { url: string; origin: string; posts: SiteQueries; site: SiteContentQueries; development?: boolean; }
interface ManifestEntry { file: string; css?: string[]; imports?: string[]; isEntry?: boolean; }

// Shared components can have their CSS extracted into separate Vite chunks.
export function entryStyles(manifest: Record<string, ManifestEntry>, root: string) {
  const visited = new Set<string>(), files = new Set<string>();
  function collect(key: string) {
    if (visited.has(key)) return;
    visited.add(key);
    const chunk = manifest[key];
    if (!chunk) return;
    chunk.imports?.forEach(collect);
    chunk.css?.forEach(file => files.add(file));
  }
  collect(root);
  return [...files];
}

export async function renderSitePage(context: RenderContext): Promise<{ html: string; status: number }> {
  const pendingSettings = Promise.resolve(context.site.getSettings()).then(withDefaultAvatar);
  const [settings, page, manifestSource] = await Promise.all([
    pendingSettings, loadSitePage(context.url, context.posts, context.site, pendingSettings),
    context.development ? undefined : readFile(resolve(import.meta.dirname, "../client/.vite/manifest.json"), "utf8"),
  ]);
  const state = reactive<SiteState>({ path: context.url.split("?")[0]!, origin: context.origin, page, settings });
  const { app, router } = createSiteApp(state);
  await router.push(context.url);
  await router.isReady();
  const content = await renderToString(app);
  const meta = headFor(state);
  const safe = escapeAttribute;
  let styles = "", scripts = "";
  if (manifestSource === undefined) {
    scripts = '<script type="module" src="/@vite/client"></script><script type="module" src="/src/entry-client.ts"></script>';
  } else {
    const manifest = JSON.parse(manifestSource) as Record<string, ManifestEntry>;
    const entry = manifest["index.html"];
    if (!entry?.isEntry) throw new Error("生产客户端入口未出现在 Vite manifest 中。");
    styles = entryStyles(manifest, "index.html").map((file) => `<link rel="stylesheet" href="/${safe(file)}">`).join("");
    scripts = `<script type="module" src="/${safe(entry.file)}"></script>`;
  }
  const image = meta.image ? `<meta property="og:image" content="${safe(meta.image)}"><meta property="twitter:image" content="${safe(meta.image)}">` : "";
  const json = JSON.stringify(state).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  // 主题要在首次绘制前生效，直接嵌入静态脚本，避免 HTML 解析等待额外的网络请求。
  return { status: page.kind === "notfound" ? 404 : 200, html: `<!doctype html><html lang="${safe(settings.language ?? 'zh-CN')}" data-accent="${safe(settings.accent ?? 'random')}" data-gray-days="${settings.grayDays !== false}" data-reduce-motion="${!!settings.reduceMotion}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${safe(meta.title)}</title><meta name="description" content="${safe(meta.description)}"><meta name="author" content="${safe(meta.author)}"><meta name="robots" content="${meta.noindex ? "noindex" : "index,follow"}"><link rel="canonical" href="${safe(meta.canonical)}"><meta property="og:type" content="${page.kind === "post" ? "article" : "website"}"><meta property="og:site_name" content="${safe(settings.title)}"><meta property="og:title" content="${safe(meta.title)}"><meta property="og:description" content="${safe(meta.description)}"><meta property="og:url" content="${safe(meta.canonical)}"><meta property="twitter:card" content="${meta.image ? "summary_large_image" : "summary"}"><meta property="twitter:title" content="${safe(meta.title)}"><meta property="twitter:description" content="${safe(meta.description)}">${image}<link rel="alternate" type="application/rss+xml" title="${safe(settings.title)} RSS" href="${safe((settings.url ?? state.origin).replace(/\/$/, ""))}/rss.xml"><link rel="sitemap" type="application/xml" href="${safe((settings.url ?? state.origin).replace(/\/$/, ""))}/sitemap-index.xml"><link rel="icon" type="image/jpeg" href="/images/hanbing.jpg"><script>${themeScript}</script>${styles}</head><body><div id="app">${content}</div><script id="__HONOBLOG_STATE__" type="application/json">${json}</script>${scripts}</body></html>` };
}
