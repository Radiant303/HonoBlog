import { renderedHeadings, replaceHtmlTags } from "@honoblog/markdown/rendered-html";
import type { PublicHeading } from "../common/posts";
import { isDecimalInteger, isHexadecimal } from "../utils/text";
export { renderMarkdown, markdownToText, countWords, type RenderedMarkdown } from "@honoblog/markdown";

const headingEntities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

// 目录只解码数字实体和五种 XML 实体。保留未知实体，避免改变已有的标题和锚点。
function decodeEntity(name: string): string | undefined {
  if (Object.hasOwn(headingEntities, name)) return headingEntities[name];
  if (name.startsWith("#x") && isHexadecimal(name.slice(2))) {
    return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
  }
  if (name.startsWith("#") && isDecimalInteger(name.slice(1))) {
    return String.fromCodePoint(Number(name.slice(1)));
  }
}

function decodeHtml(value: string): string {
  if (!value.includes("&")) return value;
  const [start, ...parts] = value.split("&");
  let result = start!;
  for (const part of parts) {
    const end = part.indexOf(";");
    const decoded = end > 0 ? decodeEntity(part.slice(0, end).toLowerCase()) : undefined;
    result += decoded === undefined ? "&" + part : decoded + part.slice(end + 1);
  }
  return result;
}

export function extractHeadings(html: string): PublicHeading[] {
  const result: PublicHeading[] = [];
  for (const { depth, id, content } of renderedHeadings(html)) {
    const text = decodeHtml(replaceHtmlTags(content, "")).trim();
    result.push({ depth, id: decodeHtml(id), text });
  }
  return result;
}
