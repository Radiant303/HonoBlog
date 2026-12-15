import type { PublicHeading } from "../common/posts";
export { renderMarkdown, markdownToText, countWords, type RenderedMarkdown } from "@honoblog/markdown";

function decodeHtml(value: string): string {
  return value.replace(/&(?:#(\d+)|#x([\da-f]+)|amp|lt|gt|quot|apos);/gi, (_, decimal: string, hex: string) => {
    if (decimal) return String.fromCodePoint(Number(decimal));
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    return entities[_.slice(1, -1).toLowerCase()] ?? _;
  });
}

export function extractHeadings(html: string): PublicHeading[] {
  const result: PublicHeading[] = [];
  for (const match of html.matchAll(/<h([1-6])\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)) {
    result.push({ depth: Number(match[1]), id: decodeHtml(match[2]!), text: decodeHtml(match[3]!.replace(/<[^>]*>/g, "")).trim() });
  }
  return result;
}
