import type { HeadMeta, SiteState } from "../common/types";
import { canonicalUrl } from "./format";

export function headFor(state: SiteState): HeadMeta {
  const { page, settings } = state;
  const origin = settings.url ?? state.origin;
  const path = page.kind === "home" && page.number === 1 ? "/" : state.path.split("?")[0]!;
  return { title: page.kind === "home" ? settings.title : `${page.title} - ${settings.title}`,
    description: page.description, keywords: settings.keywords.join(","), author: settings.author,
    canonical: canonicalUrl(origin, path), ...(page.kind === "post" && page.post.cover ? { image: page.post.cover } : {}), noindex: page.kind === "notfound" };
}
export function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
export function applyHead(meta: HeadMeta): void {
  document.title = meta.title;
  const values: Record<string, string> = { description: meta.description, keywords: meta.keywords, author: meta.author,
    "og:title": meta.title, "og:description": meta.description, "og:url": meta.canonical, "twitter:title": meta.title, "twitter:description": meta.description };
  for (const [name, content] of Object.entries(values)) {
    const property = name.startsWith("og:") ? "property" : "name";
    const element = document.head.querySelector<HTMLMetaElement>(`meta[${property}="${name}"]`);
    if (element) element.content = content;
  }
  for (const name of ["og:image", "twitter:image"]) {
    const element = document.head.querySelector<HTMLMetaElement>(`meta[property="${name}"]`);
    if (meta.image && element) element.content = meta.image;
    else if (element) element.remove();
  }
  const robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (robots) robots.content = meta.noindex ? "noindex" : "index,follow";
  const link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (link) link.href = meta.canonical;
}
