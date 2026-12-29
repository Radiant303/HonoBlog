import { isAsciiWordChar } from "./characters";

// 沿用旧文章的标识规则，优先使用最后一个有效值。data-id 也会命中，hiddenid 不会。
function readHeading(html: string, start: number, tagEnd: number, closingTag: string) {
  const prefix = 'id="';
  const tag = html.slice(start, tagEnd);
  let index = tag.lastIndexOf(prefix);
  while (index > 0) {
    const valueStart = start + index + prefix.length;
    const end = html.indexOf('"', valueStart);
    if (end > valueStart && !isAsciiWordChar(tag.charAt(index - 1))) {
      // 引号内的 > 属于标识。残缺属性可能跨过结束标签，此时继续检查前一个标识。
      const openEnd = end < tagEnd ? tagEnd : html.indexOf(">", end + 1);
      const close = html.indexOf(closingTag, openEnd + 1);
      if (openEnd >= 0 && close >= 0) {
        return { id: html.slice(valueStart, end), content: html.slice(openEnd + 1, close), close };
      }
    }
    index = tag.lastIndexOf(prefix, index - 1);
  }
}

// 只读取渲染器输出的 h1～h6。通用 HTML 解析器会补齐残缺标签，改变旧文章的目录。
export function* renderedHeadings(html: string) {
  let cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf("<h", cursor);
    if (start < 0) break;
    cursor = start + 2;
    const level = html.charAt(cursor);
    if (level < "1" || level > "6" || isAsciiWordChar(html.charAt(cursor + 1))) continue;
    const tagEnd = html.indexOf(">", cursor);
    if (tagEnd < 0) break;
    const closingTag = "</h" + level + ">";
    const heading = readHeading(html, start, tagEnd, closingTag);
    if (!heading) continue;
    yield { depth: Number(level), id: heading.id, content: heading.content };
    cursor = heading.close + closingTag.length;
  }
}

export function replaceHtmlTags(html: string, replacement: string, options?: { keepEmptyTags: boolean }): string {
  let text = "";
  let cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf("<", cursor);
    if (start < 0) break;
    const end = html.indexOf(">", start + 1);
    if (end < 0) break;
    text += html.slice(cursor, start);
    text += options?.keepEmptyTags && end === start + 1 ? "<>" : replacement;
    cursor = end + 1;
  }
  return text + html.slice(cursor);
}
