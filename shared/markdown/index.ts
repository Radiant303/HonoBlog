import { unified } from "unified";
import { isAsciiWordChar, isLetterOrNumber } from "./characters";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkMath from "remark-math";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import type { Schema } from "hast-util-sanitize";
import type { Root, RootContent } from "mdast";
import type { Element, ElementContent, Nodes, Properties, Root as HastRoot } from "hast";

export interface RenderedMarkdown {
  /** 完成清洗、代码高亮、公式渲染和结构增强后的 HTML 字符串。 */
  html: string;
  /** 从 Markdown 语法树提取的纯文本，不含原始 HTML 和前置元数据。 */
  text: string;
  /** 汉字、日文假名、韩文字符数与其他文字单词数之和，非负整数。 */
  wordCount: number;
  /** 预计阅读分钟数，按每分钟 300 字向上取整；字数为 0 时为 0。 */
  readingMinutes: number;
}

const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [...new Set([...(defaultSchema.tagNames ?? []), "abbr", "sub", "sup", "kbd", "mark", "span", "safe-embed"])],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), ["className", "spoiler"]],
    // 沿用清洗器的代码语言白名单，保留 language-ts，过滤空的 language-。
    code: [...(defaultSchema.attributes?.code ?? []), ["className", "math-inline", "math-display"]],
    "safe-embed": [["dataProvider", "youtube", "bilibili", "codepen"], "dataId", "dataAuthor"],
  },
};

type DirectiveNode = {
  type: string;
  name?: string;
  attributes?: Record<string, string | null>;
  children?: DirectiveNode[];
  value?: string;
  data?: { hName?: string; hProperties?: Properties };
};

function isEmbedSlug(value: string): boolean {
  if (value.length === 0) return false;
  for (const character of value) {
    if (!isAsciiWordChar(character) && character !== "-") return false;
  }
  return true;
}

function isValidEmbedId(provider: string, id: string): boolean {
  switch (provider) {
    case "youtube":
      return id.length >= 6 && id.length <= 30 && isEmbedSlug(id);
    case "bilibili":
      return id.startsWith("BV") && id.length === 12 && !id.includes("-") && isEmbedSlug(id);
    case "codepen":
      return id.length <= 100 && isEmbedSlug(id);
    default:
      return false;
  }
}

function createEmbedProperties(
  name: string | undefined,
  attributes: Record<string, string | null> | undefined,
): Properties | undefined {
  if (!name) return undefined;
  const id = attributes?.id?.trim() ?? "";
  if (!isValidEmbedId(name, id)) return undefined;

  const properties: Properties = { dataProvider: name, dataId: id };
  const author = attributes?.author ?? "";
  if (name === "codepen" && author.length <= 80 && isEmbedSlug(author)) properties.dataAuthor = author;
  return properties;
}

function createSpoilerParts(value: string): DirectiveNode[] {
  const parts: DirectiveNode[] = [];
  let cursor = 0;
  let open = value.indexOf("||");
  while (open !== -1) {
    const close = value.indexOf("|", open + 2);
    if (close === -1) break;
    const content = value.slice(open + 2, close);
    if (!content || content.includes("\n") || !value.startsWith("||", close)) {
      // 连续 3 个竖线时，后 2 个仍可能是起始标记。
      open = value.indexOf("||", open + 1);
      continue;
    }
    if (open > cursor) parts.push({ type: "text", value: value.slice(cursor, open) });
    parts.push({
      type: "spoiler",
      value: content,
      children: [{ type: "text", value: content }],
      data: { hName: "span", hProperties: { className: ["spoiler"], title: "你知道的太多了" } },
    });
    cursor = close + 2;
    open = value.indexOf("||", cursor);
  }
  if (cursor < value.length) parts.push({ type: "text", value: value.slice(cursor) });
  return parts;
}

function markdownExtensions() {
  return (tree: Root) => {
    const visit = (node: DirectiveNode): DirectiveNode[] | null => {
      if (node.type === "leafDirective") {
        const embedProperties = createEmbedProperties(node.name?.toLowerCase(), node.attributes);
        if (embedProperties) node.data = { hName: "safe-embed", hProperties: embedProperties };
      }
      if (node.type === "text" && typeof node.value === "string" && node.value.includes("||")) {
        return createSpoilerParts(node.value);
      }
      node.children?.forEach((child, index, siblings) => {
        const replacement = visit(child);
        if (replacement) siblings.splice(index, 1, ...replacement);
      });
      return null;
    };
    visit(tree as unknown as DirectiveNode);
  };
}

const linkIcon: Element = {
  type: "element",
  tagName: "i",
  properties: { className: ["iconfont", "icon-external-link"], ariaHidden: "true" },
  children: [],
};

function isFragmentRoot(value: unknown): value is HastRoot {
  return typeof value === "object" && value !== null && "type" in value && value.type === "root";
}

function isExternalLink(element: Element): boolean {
  const href = element.properties.href;
  if (element.tagName !== "a" || typeof href !== "string") return false;
  const prefix = href.slice(0, "https://".length).toLowerCase();
  return prefix.startsWith("http://") || prefix.startsWith("https://");
}

function addHeadingAnchor(element: Element): void {
  const existingClasses = Array.isArray(element.properties.className) ? element.properties.className : [];
  element.properties.className = [...new Set([...existingClasses, "heading"])];
  element.properties.tabIndex = -1;
  element.children.push({
    type: "element",
    tagName: "a",
    properties: {
      className: ["heading-anchor"],
      href: `#${element.properties.id}`,
      ariaLabel: "链接到此标题",
    },
    children: [{
      type: "element",
      tagName: "i",
      properties: { className: ["iconfont", "icon-link"], ariaHidden: "true" },
      children: [],
    }],
  });
}

function resolveCodeLanguage(element: Element): string {
  const code = element.children.find((item): item is Element => item.type === "element" && item.tagName === "code");
  const classes = code?.properties.className ?? code?.properties.class;
  let classList: unknown[] = [];
  if (Array.isArray(classes)) classList = classes;
  else if (typeof classes === "string") classList = classes.split(" ");
  const languageClass = classList.find((name) => String(name).startsWith("language-"));
  if (languageClass === undefined) return "text";
  const language = String(languageClass).slice(9);
  return language === "" ? "text" : language;
}

function wrapCodeBlock(element: Element): Element {
  return {
    type: "element",
    tagName: "div",
    properties: { className: ["code-block"] },
    children: [
      { type: "element", tagName: "span", properties: { className: ["lang-tag"] }, children: [{ type: "text", value: resolveCodeLanguage(element) }] },
      element,
    ],
  };
}

function wrapImageFigure(element: Element, image: Element): Element {
  const title = typeof image.properties.title === "string" ? image.properties.title.trim() : "";
  const children: ElementContent[] = [image];
  if (title !== "") {
    children.push({ type: "element", tagName: "figcaption", properties: {}, children: [{ type: "text", value: title }] });
  }
  return { ...element, tagName: "figure", children };
}

function renderEmbed(element: Element): ElementContent {
  const props = element.properties;
  const provider = String(props.dataProvider ?? props["data-provider"] ?? "");
  const id = String(props.dataId ?? props["data-id"] ?? "");
  const author = String(props.dataAuthor ?? props["data-author"] ?? "anonymous");
  const sources: Record<string, string> = {
    youtube: `https://www.youtube-nocookie.com/embed/${id}`,
    bilibili: `https://player.bilibili.com/player.html?isOutside=true&bvid=${id}`,
    codepen: `https://codepen.io/${author}/embed/${id}?default-tab=result`,
  };
  const titles: Record<string, string> = {
    youtube: "YouTube 视频",
    bilibili: "Bilibili 视频",
    codepen: "CodePen 示例",
  };
  const source = Object.hasOwn(sources, provider) ? sources[provider] : undefined;
  if (!source) return { type: "text", value: "" };
  return {
    type: "element",
    tagName: "div",
    properties: { className: ["embed-frame", provider === "codepen" ? "embed-codepen" : "embed-video"] },
    children: [{
      type: "element",
      tagName: "iframe",
      properties: {
        src: source,
        title: titles[provider] ?? "",
        loading: "lazy",
        // YouTube 需要来源标识。预览时只发送站点来源，保留后台其余请求的同源策略。
        referrerPolicy: provider === "youtube" ? "strict-origin" : undefined,
        allow: provider === "youtube" ? "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" : undefined,
        allowFullScreen: true,
      },
      children: [],
    }],
  };
}

const headingTags = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

function enhanceElement(element: Element): ElementContent {
  if (headingTags.has(element.tagName) && typeof element.properties.id === "string") {
    addHeadingAnchor(element);
  }
  if (isExternalLink(element)) {
    element.properties.target = "_blank";
    element.properties.rel = ["noopener", "noreferrer"];
  }
  if (element.tagName === "img") {
    element.properties.loading = "lazy";
    element.properties.decoding = "async";
  }
  if (element.tagName === "th" || element.tagName === "td") {
    const align = element.properties.align;
    if (align === "left" || align === "right" || align === "center") element.properties.style = `text-align:${align}`;
    delete element.properties.align;
  }
  if (element.tagName === "pre") return wrapCodeBlock(element);

  const onlyChild = element.children.length === 1 ? element.children[0] : undefined;
  if (element.tagName === "p" && onlyChild?.type === "element" && onlyChild.tagName === "img") {
    return wrapImageFigure(element, onlyChild);
  }
  if (element.tagName === "safe-embed") return renderEmbed(element);
  return element;
}

function wrapTable(child: Element): Element {
  return {
    type: "element",
    tagName: "div",
    properties: { className: ["table-wrapper"], tabIndex: 0, role: "region", ariaLabel: "可横向滚动的表格" },
    children: [child],
  };
}

function enhanceHtml() {
  return (tree: HastRoot) => {
    function visitChildren(parent: HastRoot | Element): void {
      const mappedChildren: ElementContent[] = [];
      for (const child of parent.children) {
        if (child.type !== "element") {
          // Shiki 用片段根节点替代高亮后的 `pre` 元素。
          if (isFragmentRoot(child)) visitChildren(child);
          mappedChildren.push(child as ElementContent);
          continue;
        }
        visitChildren(child);
        mappedChildren.push(enhanceElement(child));
      }

      // 表格容器与外链图标都必须是原型中的独立元素节点。
      const nextChildren: ElementContent[] = [];
      for (const child of mappedChildren) {
        if (child.type === "element" && child.tagName === "p" && child.children.length === 0) continue;
        if (child.type !== "element") {
          nextChildren.push(child);
          continue;
        }
        if (child.tagName === "table") {
          nextChildren.push(wrapTable(child));
          continue;
        }
        nextChildren.push(child);
        if (isExternalLink(child)) nextChildren.push(structuredClone(linkIcon));
      }
      parent.children = nextChildren;
    }

    visitChildren(tree);
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter)
  .use(remarkMath)
  .use(remarkDirective)
  .use(markdownExtensions)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize, sanitizeSchema)
  .use(rehypeSlug)
  .use(rehypeStringify);

const loadCode = () => import("@shikijs/rehype").then(({ default: shiki }) =>
  unified().use(shiki, {
    langs: [],
    lazy: true,
    onError() { /* 未知语言保留原始代码与语言标签。 */ },
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
    addLanguageClass: true,
  }));
const loadMath = () => import("rehype-katex").then(({ default: katex }) => unified().use(katex));
let highlighter: ReturnType<typeof loadCode> | undefined;
let formulas: ReturnType<typeof loadMath> | undefined;
const enhance = enhanceHtml();
const wordsPerMinute = 300;

function findRequiredPlugins(tree: HastRoot) {
  let hasCode = false;
  let hasMath = false;
  function visit(node: Nodes): void {
    if (node.type !== "element" || (hasCode && hasMath)) return;
    const classes = node.properties.className;
    if (Array.isArray(classes)) {
      if (classes.some((name) => name === "math-inline" || name === "math-display" || name === "language-math")) hasMath = true;
      else if (node.tagName === "code" && classes.some((name) => String(name).startsWith("language-"))) hasCode = true;
    }
    for (const child of node.children) visit(child);
  }
  for (const child of tree.children) visit(child);
  return { code: hasCode, math: hasMath };
}

function inlineText(node: RootContent): string {
  if (node.type === "html" || node.type === "yaml") return "";
  if (node.type === "image") return node.alt ?? "";
  if (node.type === "break") return "\n";
  if ("value" in node && typeof node.value === "string") return node.value;
  if ("children" in node) {
    let text = "";
    for (const child of node.children) text += inlineText(child as RootContent);
    return text;
  }
  return "";
}

function trimTrailingLineBreaks(text: string): string {
  let end = text.length;
  while (text[end - 1] === "\n") end--;
  return text.slice(0, end);
}

function blockText(node: Root | RootContent): string {
  if (node.type === "html" || node.type === "yaml") return "";
  if (node.type === "code" || node.type === "math") return `${node.value}\n\n`;
  if (node.type === "paragraph" || node.type === "heading") return `${inlineText(node)}\n\n`;
  if (node.type === "list") {
    const items: string[] = [];
    for (const item of node.children) items.push(`- ${trimTrailingLineBreaks(blockText(item))}`);
    return `${items.join("\n")}\n\n`;
  }
  if (node.type === "tableRow") {
    const cells: string[] = [];
    for (const cell of node.children) cells.push(inlineText(cell));
    return `${cells.join("\t")}\n`;
  }
  if (node.type === "thematicBreak") return "";
  if ("children" in node) {
    let text = "";
    for (const child of node.children) text += blockText(child as RootContent);
    return text;
  }
  return inlineText(node);
}

function normalizeLineEndings(text: string): string {
  return text.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
}

export function markdownToText(tree: Root): string {
  const lines = normalizeLineEndings(blockText(tree)).split("\n");
  const result: string[] = [];
  let hasBlankLine = false;
  for (const line of lines) {
    if (line === "") {
      hasBlankLine = true;
      continue;
    }
    // 只在两行正文之间保留一个空行。代码行的首尾空格须保留。
    if (hasBlankLine && result.length > 0) result.push("");
    result.push(line);
    hasBlankLine = false;
  }
  return result.join("\n");
}

// 汉字、平假名、片假名和韩文逐字计数。字符串方法无法查询 Unicode 文字系统，
// Intl.Segmenter 按词切分时又可能把多个汉字合并。例如“文章”计 2 字，“Vue”计 1 词。
const cjkCharacterPattern = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const wordConnectors = new Set(["'", "’", "_", "-"]);

export function countWords(text: string): number {
  let count = 0;
  let previous: "boundary" | "word" | "connector" = "boundary";
  for (const character of text) {
    if (cjkCharacterPattern.test(character)) {
      count++;
      previous = "boundary";
    } else if (isLetterOrNumber(character)) {
      if (previous === "boundary") count++;
      previous = "word";
    } else if (previous === "word" && wordConnectors.has(character)) {
      // 两段之间只允许一个连接符。Vue-3 计 1 词，Vue--3 计 2 词。
      previous = "connector";
    } else {
      previous = "boundary";
    }
  }
  return count;
}

/**
 * 将 Markdown 渲染为清洗并增强后的 HTML，同时提取纯文本、字数和阅读时长。
 * 代码高亮和数学公式插件只在文档包含对应内容时按需加载。
 * @param markdown Markdown 源文本，兼容 CRLF 和 CR 换行。
 * @returns HTML、纯文本、字数和阅读分钟数。
 * @throws {Error} 解析、清洗、插件加载或渲染失败时抛出原始异常。
 */
export async function renderMarkdown(markdown: string): Promise<RenderedMarkdown> {
  const normalized = normalizeLineEndings(markdown);
  const tree = processor.parse(normalized) as Root;
  const text = markdownToText(tree);
  const htmlTree = await processor.run(tree);
  // 先清洗，再按实际内容加载代码高亮和数学公式；普通文章无需初始化这两个引擎。
  const features = findRequiredPlugins(htmlTree);
  const [mathPlugin, codePlugin] = await Promise.all([
    features.math ? (formulas ??= loadMath()) : undefined,
    features.code ? (highlighter ??= loadCode()) : undefined,
  ]);
  await mathPlugin?.run(htmlTree);
  await codePlugin?.run(htmlTree);
  enhance(htmlTree);
  const html = processor.stringify(htmlTree);
  const wordCount = countWords(text);
  const readingMinutes = wordCount === 0 ? 0 : Math.ceil(wordCount / wordsPerMinute);
  return { html, text, wordCount, readingMinutes };
}
