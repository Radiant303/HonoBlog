import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkFrontmatter from "remark-frontmatter";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import type { Schema } from "hast-util-sanitize";
import type { Root, RootContent } from "mdast";

export interface RenderedMarkdown {
  html: string;
  text: string;
  wordCount: number;
  readingMinutes: number;
}

const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [
    ...new Set([
      ...(defaultSchema.tagNames ?? []),
      "abbr",
      "sub",
      "sup",
      "kbd",
      "mark",
    ]),
  ],
  attributes: {
    ...defaultSchema.attributes,
    code: [
      ...(defaultSchema.attributes?.code ?? []),
      ["className", /^language-./, "math-inline", "math-display"],
    ],
  },
};

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize, sanitizeSchema)
  .use(rehypeSlug)
  .use(rehypeKatex)
  .use(rehypeStringify);

function inlineText(node: RootContent): string {
  if (node.type === "html" || node.type === "yaml") return "";
  if (node.type === "image") return node.alt ?? "";
  if (node.type === "break") return "\n";
  if ("value" in node && typeof node.value === "string") return node.value;
  if ("children" in node) {
    return node.children.map((child) => inlineText(child as RootContent)).join("");
  }
  return "";
}

function blockText(node: Root | RootContent): string {
  if (node.type === "html" || node.type === "yaml") return "";
  if (node.type === "code") return `${node.value}\n\n`;
  if (node.type === "math") return `${node.value}\n\n`;
  if (node.type === "paragraph" || node.type === "heading") {
    return `${inlineText(node)}\n\n`;
  }
  if (node.type === "list") {
    return `${node.children
      .map((item) => `- ${blockText(item).replace(/\n+$/g, "")}`)
      .join("\n")}\n\n`;
  }
  if (node.type === "tableRow") {
    return `${node.children.map((cell) => inlineText(cell)).join("\t")}\n`;
  }
  if (node.type === "thematicBreak") return "";
  if ("children" in node) {
    return node.children.map((child) => blockText(child as RootContent)).join("");
  }
  return inlineText(node);
}

export function markdownToText(tree: Root): string {
  return blockText(tree)
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");
}

export function countWords(text: string): number {
  const cjkPattern = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
  const cjkCharacters = text.match(cjkPattern)?.length ?? 0;
  const otherWords = text
    .replace(cjkPattern, " ")
    .match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu)?.length;
  return cjkCharacters + (otherWords ?? 0);
}

export async function renderMarkdown(markdown: string): Promise<RenderedMarkdown> {
  const normalized = markdown.replace(/\r\n?/g, "\n");
  const tree = processor.parse(normalized) as Root;
  const text = markdownToText(tree);
  const htmlTree = await processor.run(tree);
  const html = processor.stringify(htmlTree);
  const wordCount = countWords(text);

  return {
    html,
    text,
    wordCount,
    readingMinutes: wordCount === 0 ? 0 : Math.ceil(wordCount / 300),
  };
}
