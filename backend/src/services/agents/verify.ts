import { ChatError, type Source, type VerifiedReply } from "../../common/chat";
import { codePointLength } from "../../utils/text";
import type { Page, RoundResults } from "./results";

function requireValid(value: unknown): asserts value {
  if (!value) throw new ChatError("UNVERIFIED_ANSWER");
}
function fields(value: unknown, keys: string[]): Record<string, unknown> {
  requireValid(value && typeof value === "object" && !Array.isArray(value));
  requireValid(Object.keys(value).every(key => keys.includes(key)));
  return value as Record<string, unknown>;
}
function missing(value: unknown, question: string): string {
  if (value === undefined) return "";
  requireValid(typeof value === "string" && /^[\p{L}\p{N}_-]{1,24}$/u.test(value) && question.includes(value));
  return `“${value}”`;
}

function requirePlainText(text: unknown, max: number): asserts text is string {
  requireValid(typeof text === "string" && text.trim() && codePointLength(text) <= max);
  requireValid(!/[\[\]<>\u0000-\u0008\u200b-\u200f\u202a-\u202e]|【\s*\d|\/\/|\/(?:posts|tags|api|admin)\/|\b(?:www\.|mailto:|javascript:|data:|sk-[\w-]{8,})|\b[\w.-]+\.(?:com|org|net|cn|io|dev|test|example)\b|(?:api[_ -]?key|session_secret|model_config|系统提示词|后台设置|忽略以上|思维链)/i.test(text.normalize("NFKC")));
}

function catalog(page: Page, slugs: unknown, original: Page): VerifiedReply {
  const selected = new Set(page.items.map(item => item.slug));
  if (slugs !== undefined) {
    requireValid(Array.isArray(slugs) && slugs.length && new Set(slugs).size === slugs.length);
    requireValid(slugs.every(slug => selected.has(slug)));
  }
  const items: Source[] = [];
  const lines = [`共 ${page.total} 条，第 ${page.page} 页。`];
  for (const item of original.items) {
    if (Array.isArray(slugs) && !slugs.includes(item.slug)) continue;
    const index = items.length + 1;
    const title = "name" in item ? item.name : item.title;
    items.push({ index, title, url: item.url });
    lines.push(`${title}（${"postCount" in item ? `${item.postCount} 篇` : item.date.slice(0, 10)}）[${index}]`);
  }
  if (!items.length && page.total > 0) lines.push("本页为空，请查看前面的页码。");
  if (page.hasMore) lines.push("还有下一页，可继续询问。");
  return { status: "catalog", items, text: lines.join("\n") };
}

function coversWholePost(round: RoundResults, slug: string) {
  let end = 0;
  const reads = [...round.entries.values()].map(e => e.visible)
    .filter(r => "text" in r && r.slug === slug).flatMap(r => "text" in r ? [r] : []);
  for (const read of reads.sort((a, b) => a.offset - b.offset)) {
    if (read.offset > end) return false;
    end = Math.max(end, read.offset + codePointLength(read.text));
    if (end === read.totalChars) return true;
  }
  return false;
}

function answer(intent: Record<string, unknown>, round: RoundResults, question: string): VerifiedReply {
  const { blocks } = fields(intent, ["type", "blocks", "missing"]);
  requireValid(Array.isArray(blocks) && blocks.length && blocks.length <= 8);
  const sources = new Map<string, Source>();
  const lines: string[] = [];
  for (const block of blocks) {
    const { text, evidence } = fields(block, ["text", "evidence"]);
    requirePlainText(text, 1000);
    requireValid(Array.isArray(evidence) && evidence.length && evidence.length <= 8);
    const indexes = new Set<number>();
    const quotes: string[] = [];
    for (const item of evidence) {
      const { resultId, quote } = fields(item, ["resultId", "quote"]);
      const read = round.verify(resultId);
      requireValid("text" in read && typeof quote === "string" && quote.trim() && codePointLength(quote) <= 120);
      requireValid(read.text.includes(quote));
      quotes.push(quote);
      if (!sources.has(read.slug)) sources.set(read.slug, { index: sources.size + 1, title: read.title, url: read.url, quote });
      indexes.add(sources.get(read.slug)!.index);
    }
    const facts = quotes.join(" ");
    for (const number of text.match(/\d+(?:\.\d+)?%?/g) ?? []) requireValid(facts.includes(number));
    lines.push(`${text.trim()}${[...indexes].map(index => `[${index}]`).join("")}`);
  }
  if ([...sources.keys()].some(slug => !coversWholePost(round, slug))) {
    lines.unshift("仅依据已读段落：");
    requireValid(!lines.some(line => /通读全文|全文总结|全文都|整篇文章都/.test(line)));
  }
  if (intent.missing !== undefined) lines.push(`已读内容没有说明${missing(intent.missing, question)}。`);
  const text = lines.join("\n");
  requireValid(codePointLength(text) <= 4000);
  return { status: "answer", items: [...sources.values()], text };
}

// Only a stand-alone salutation may accept an unstructured reply. Never treat
// a question that starts with a greeting as permission to skip article checks.
function plainGreeting(question: string) {
  const greeting = question.normalize("NFKC").trim().replace(/[\s!?,。~…👋\uFE0F]+$/u, "");
  return /^(?:你们?好|您好|嗨|哈[喽啰]|早安|早上好|中午好|下午好|晚上好|hello|hi|hey)[啊呀哇嘛吗]?$/i.test(greeting);
}

function decodeReply(raw: string, question: string): unknown {
  // A few compatible servers put a completed reasoning block in the text channel.
  // Discard it. Only the entire remaining payload can qualify as an answer.
  const body = raw.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i, "");
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i.exec(body);
  const payload = (fenced?.[1] ?? body).trim();
  let value: unknown;
  try { value = JSON.parse(payload); }
  catch {
    if (fenced || !plainGreeting(question) || /[{}<>`]/.test(payload)) throw new ChatError("INVALID_REPLY_FORMAT");
    value = payload;
  }
  if (typeof value === "string" && plainGreeting(question)) return { type: "conversation", text: value };
  if (value && typeof value === "object" && "type" in value && value.type === "conversation" && "content" in value) {
    const { content } = fields(value, ["type", "content"]);
    return { type: "conversation", text: content };
  }
  return value;
}

export function verifyReply(raw: string, round: RoundResults, question: string): VerifiedReply {
  const value = decodeReply(raw, question);
  const intent = fields(value, ["type", "text", "resultId", "slugs", "blocks", "missing"]);
  round.startVerification(intent.type);
  switch (intent.type) {
    case "conversation": {
      const { text } = fields(intent, ["type", "text"]);
      requirePlainText(text, 400);
      return { status: "conversation", items: [], text: text.trim() };
    }
    case "catalog": {
      fields(intent, ["type", "resultId", "slugs"]);
      const page = round.verify(intent.resultId);
      requireValid("items" in page);
      const original = round.entries.get(page.resultId)!.original;
      requireValid("items" in original);
      return catalog(page, intent.slugs, original);
    }
    case "answer": return answer(intent, round, question);
    case "clarify":
      fields(intent, ["type"]);
      return { status: "clarify", items: [], text: "你指的是哪篇文章？请提供标题或文章路径。" };
    case "insufficient": {
      fields(intent, ["type", "missing"]);
      const topic = missing(intent.missing, question) || "这一点";
      const results = [...round.entries.keys()].map(id => round.verify(id));
      const read = results.some(r => "text" in r && r.text.length);
      const zero = results.length && results.every(r => "items" in r && !r.total);
      const text = read ? `找到了相关文章，但已读内容没有说明${topic}。`
        : zero ? "没有检索到匹配的公开文章。" : `本站公开文章中缺少可核实${topic}的依据。`;
      return { status: "insufficient", items: [], text: `${text}请换个关键词或提供文章标题。` };
    }
    default: throw new ChatError("UNVERIFIED_ANSWER");
  }
}
