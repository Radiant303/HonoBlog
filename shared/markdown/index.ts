import { unified } from "unified";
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
  html: string;
  text: string;
  wordCount: number;
  readingMinutes: number;
}

const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [...new Set([...(defaultSchema.tagNames ?? []), "abbr", "sub", "sup", "kbd", "mark", "span", "safe-embed"])],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), ["className", "spoiler"]],
    code: [...(defaultSchema.attributes?.code ?? []), ["className", /^language-./, "math-inline", "math-display"]],
    "safe-embed": [["dataProvider", "youtube", "bilibili", "codepen"], "dataId", "dataAuthor"],
  },
};

type DirectiveNode = { type: string; name?: string; attributes?: Record<string, string | null>;
  children?: DirectiveNode[]; value?: string; data?: { hName?: string; hProperties?: Properties } };

function markdownExtensions() {
  return (tree: Root) => {
    const visit = (node: DirectiveNode): DirectiveNode[] | null => {
      if (node.type === "leafDirective") {
        const name = node.name?.toLowerCase();
        const id = node.attributes?.id?.trim() ?? "";
        if (name === "youtube" && /^[\w-]{6,30}$/.test(id) || name === "bilibili" && /^BV[\w]{10}$/.test(id) ||
          name === "codepen" && /^[\w-]{1,100}$/.test(id)) {
          node.data = { hName: "safe-embed", hProperties: { dataProvider: name, dataId: id,
            ...(name === "codepen" && /^[\w-]{1,80}$/.test(node.attributes?.author ?? "") ? { dataAuthor: node.attributes!.author } : {}) } };
        }
      }
      if (node.type === "text" && typeof node.value === "string" && node.value.includes("||")) {
        const parts: DirectiveNode[] = [];
        let tail = node.value;
        const pattern = /\|\|([^|\n]+)\|\|/;
        while (pattern.test(tail)) {
          const match = pattern.exec(tail)!;
          if (match.index) parts.push({ type: "text", value: tail.slice(0, match.index) });
          parts.push({ type: "spoiler", value: match[1], children: [{ type: "text", value: match[1] }], data: { hName: "span", hProperties: { className: ["spoiler"], title: "你知道的太多了" } } });
          tail = tail.slice(match.index + match[0].length);
        }
        if (tail) parts.push({ type: "text", value: tail });
        return parts;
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

const linkIcon: Element = { type: "element", tagName: "i", properties: { className: ["iconfont", "icon-external-link"], ariaHidden: "true" }, children: [] };

function enhanceHtml() {
  return (tree: HastRoot) => {
    const visit = (parent: HastRoot | Element) => {
      parent.children = parent.children.map((child): ElementContent => {
        if (child.type !== "element") {
          // Shiki returns a fragment root in place of a highlighted pre element.
          if ((child as unknown as { type: string }).type === "root") visit(child as unknown as HastRoot);
          return child as ElementContent;
        }
        const element = child;
        visit(element);
        if (/^h[1-6]$/.test(element.tagName) && typeof element.properties.id === "string") {
          element.properties.className = [...new Set([...(Array.isArray(element.properties.className) ? element.properties.className : []), "heading"])];
          element.properties.tabIndex = -1;
          element.children.push({ type: "element", tagName: "a", properties: { className: ["heading-anchor"], href: `#${element.properties.id}`, ariaLabel: "链接到此标题" },
            children: [{ type: "element", tagName: "i", properties: { className: ["iconfont", "icon-link"], ariaHidden: "true" }, children: [] }] });
        }
        if (element.tagName === "a" && typeof element.properties.href === "string" && /^https?:\/\//i.test(element.properties.href)) {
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
        if (element.tagName === "pre") {
          const code = element.children.find((item): item is Element => item.type === "element" && item.tagName === "code");
          const classes = code?.properties.className ?? code?.properties.class;
          const classList = Array.isArray(classes) ? classes : typeof classes === "string" ? classes.split(" ") : [];
          const language = classList.find((name) => String(name).startsWith("language-"))?.toString().slice(9) || "text";
          return { type: "element", tagName: "div", properties: { className: ["code-block"] }, children: [
            { type: "element", tagName: "span", properties: { className: ["lang-tag"] }, children: [{ type: "text", value: language }] }, element,
          ] } satisfies Element;
        }
        if (element.tagName === "p" && element.children.length === 1 && element.children[0]?.type === "element" && element.children[0].tagName === "img") {
          const image = element.children[0];
          const title = typeof image.properties.title === "string" ? image.properties.title.trim() : "";
          const children: ElementContent[] = [image];
          if (title) children.push({ type: "element", tagName: "figcaption", properties: {}, children: [{ type: "text", value: title }] });
          return { ...element, tagName: "figure", children };
        }
        if (element.tagName === "safe-embed") {
          const props = element.properties;
          const provider = String(props.dataProvider ?? props["data-provider"] ?? "");
          const id = String(props.dataId ?? props["data-id"] ?? "");
          const author = String(props.dataAuthor ?? props["data-author"] ?? "anonymous");
          const sources: Record<string, string> = {
            youtube: `https://www.youtube-nocookie.com/embed/${id}`,
            bilibili: `https://player.bilibili.com/player.html?isOutside=true&bvid=${id}`,
            codepen: `https://codepen.io/${author}/embed/${id}?default-tab=result`,
          };
          if (!(provider in sources)) return { type: "text", value: "" };
          return {
            type: "element", tagName: "div",
            properties: { className: ["embed-frame", provider === "codepen" ? "embed-codepen" : "embed-video"] },
            children: [{
              type: "element", tagName: "iframe",
              properties: {
                src: sources[provider],
                title: provider === "youtube" ? "YouTube 视频" : provider === "bilibili" ? "Bilibili 视频" : "CodePen 示例",
                loading: "lazy",
                // YouTube 需要来源标识。预览时只发送站点来源，保留后台其余请求的同源策略。
                referrerPolicy: provider === "youtube" ? "strict-origin" : undefined,
                allow: provider === "youtube" ? "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" : undefined,
                allowFullScreen: true,
              },
              children: [],
            }],
          } satisfies Element;
        }
        return element;
      }).filter((child) => !(child.type === "element" && child.tagName === "p" && child.children.length === 0));
      // 表格容器与外链图标都必须是原型中的独立元素节点。
      parent.children = parent.children.flatMap((child): ElementContent[] => {
        if (child.type !== "element") return [child as ElementContent];
        if (child.tagName === "table") return [{ type: "element", tagName: "div", properties: { className: ["table-wrapper"], tabIndex: 0, role: "region", ariaLabel: "可横向滚动的表格" }, children: [child] } satisfies Element];
        if (child.tagName === "a" && typeof child.properties.href === "string" && /^https?:\/\//i.test(child.properties.href)) return [child, structuredClone(linkIcon)];
        return [child];
      });
    };
    visit(tree);
  };
}

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter).use(remarkMath).use(remarkDirective)
  .use(markdownExtensions).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeRaw)
  .use(rehypeSanitize, sanitizeSchema).use(rehypeSlug)
  .use(rehypeStringify);

const loadCode = () => import("@shikijs/rehype").then(({ default: shiki }) =>
  unified().use(shiki, { langs: [], lazy: true, onError() { /* 未知语言保留原始代码与语言标签。 */ },
    themes: { light: "github-light", dark: "github-dark" }, defaultColor: false, addLanguageClass: true }));
const loadMath = () => import("rehype-katex").then(({ default: katex }) => unified().use(katex));
let highlighter: ReturnType<typeof loadCode> | undefined;
let formulas: ReturnType<typeof loadMath> | undefined;
const enhance = enhanceHtml();

function requiredPlugins(tree: HastRoot) {
  let code = false, math = false;
  function visit(node: Nodes) {
    if (node.type !== "element" || (code && math)) return;
    const classes = node.properties.className;
    if (Array.isArray(classes)) {
      if (classes.some(c => c === "math-inline" || c === "math-display" || c === "language-math")) math = true;
      else if (node.tagName === "code" && classes.some(c => String(c).startsWith("language-"))) code = true;
    }
    node.children.forEach(visit);
  }
  tree.children.forEach(visit);
  return { code, math };
}

function inlineText(node: RootContent): string {
  if (node.type === "html" || node.type === "yaml") return "";
  if (node.type === "image") return node.alt ?? "";
  if (node.type === "break") return "\n";
  if ("value" in node && typeof node.value === "string") return node.value;
  if ("children" in node) return node.children.map((child) => inlineText(child as RootContent)).join("");
  return "";
}
function blockText(node: Root | RootContent): string {
  if (node.type === "html" || node.type === "yaml") return "";
  if (node.type === "code" || node.type === "math") return `${node.value}\n\n`;
  if (node.type === "paragraph" || node.type === "heading") return `${inlineText(node)}\n\n`;
  if (node.type === "list") return `${node.children.map((item) => `- ${blockText(item).replace(/\n+$/g, "")}`).join("\n")}\n\n`;
  if (node.type === "tableRow") return `${node.children.map((cell) => inlineText(cell)).join("\t")}\n`;
  if (node.type === "thematicBreak") return "";
  if ("children" in node) return node.children.map((child) => blockText(child as RootContent)).join("");
  return inlineText(node);
}
export function markdownToText(tree: Root): string {
  return blockText(tree).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
}
export function countWords(text: string): number {
  const cjkPattern = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
  const cjkCharacters = text.match(cjkPattern)?.length ?? 0;
  const otherWords = text.replace(cjkPattern, " ").match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu)?.length;
  return cjkCharacters + (otherWords ?? 0);
}

export async function renderMarkdown(markdown: string): Promise<RenderedMarkdown> {
  const normalized = markdown.replace(/\r\n?/g, "\n");
  const tree = processor.parse(normalized) as Root;
  const text = markdownToText(tree);
  const htmlTree = await processor.run(tree);
  // 先清洗，再按实际内容加载代码高亮和数学公式；普通文章无需初始化这两个引擎。
  const plugins = requiredPlugins(htmlTree);
  const [math, code] = await Promise.all([
    plugins.math ? (formulas ??= loadMath()) : undefined,
    plugins.code ? (highlighter ??= loadCode()) : undefined,
  ]);
  await math?.run(htmlTree);
  await code?.run(htmlTree);
  enhance(htmlTree);
  const html = processor.stringify(htmlTree);
  const wordCount = countWords(text);
  return { html, text, wordCount, readingMinutes: wordCount === 0 ? 0 : Math.ceil(wordCount / 300) };
}
