import type { HeadMeta, SiteState } from "../common/types";
import { canonicalUrl } from "./format";

export function headFor(state: SiteState): HeadMeta {
  const { page, settings } = state;
  const origin = settings.url ?? state.origin;
  const path = page.kind === "home" && page.number === 1 ? "/" : state.path.split("?")[0] ?? "";
  return {
    title: page.kind === "home" ? settings.title : `${page.title} - ${settings.title}`,
    description: page.description,
    author: settings.author,
    canonical: canonicalUrl(origin, path),
    ...(page.kind === "post" && page.post.cover ? { image: page.post.cover } : {}),
    noindex: page.kind === "notfound",
  };
}

export function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function upsertMeta(selector: string, attributes: Record<string, string>, content: string): HTMLMetaElement {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    document.head.appendChild(element);
  }
  element.content = content;
  return element;
}

export function applyHead(meta: HeadMeta): void {
  document.title = meta.title;
  const values: Record<string, string> = {
    description: meta.description,
    author: meta.author,
    "og:title": meta.title,
    "og:description": meta.description,
    "og:url": meta.canonical,
    "twitter:title": meta.title,
    "twitter:description": meta.description,
  };
  for (const [name, content] of Object.entries(values)) {
    const attribute = name.startsWith("og:") ? "property" : "name";
    upsertMeta(`meta[${attribute}="${name}"]`, { [attribute]: name }, content);
  }
  for (const name of ["og:image", "twitter:image"]) {
    const selector = `meta[property="${name}"]`;
    if (meta.image) {
      upsertMeta(selector, { property: name }, meta.image);
    } else {
      document.head.querySelector(selector)?.remove();
    }
  }
  upsertMeta('meta[name="robots"]', { name: "robots" }, meta.noindex ? "noindex" : "index,follow");
  const link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (link) link.href = meta.canonical;
}
