import type { AgentEvent, AgentTool } from "@earendil-works/pi-agent-core";
import { ChatError, type ChatEvent, type ChatLink, type ChatMetrics, type ToolName } from "../../common/chat";
import type { TaxonomyListItem } from "../../common/posts";
import { asciiLower } from "../../utils/text";
import { createToolRuntime, type AgentPostItem, type ReadPostResult, type ToolDefinition, type ToolFailure, type ToolPage } from "./contracts";
import type { PostTools } from "./posts";

export type Result = ToolPage<AgentPostItem | TaxonomyListItem> | ReadPostResult;
export type Reference = (slug: string) => { id: number; version: number } | null;
type ToolArguments = Record<string, unknown>;

interface ToolResultEntry {
  visible: Result;
  sent: boolean;
}

const invalid: ToolFailure = { code: "INVALID_ARGUMENT", message: "请按工具定义修正参数一次。", retryable: false };
const maxToolCalls = 50;
const normalizedTextKeys = ["tag", "query", "keyword", "slug"];

function createCacheKey(name: ToolName, args: ToolArguments): string {
  const normalizedArgs: ToolArguments = name === "read_post"
    ? { offset: 0, limit: 2000 }
    : { page: 1, pageSize: 5 };
  if (name === "search_posts") normalizedArgs.scope = "all";
  if (name === "list_posts") normalizedArgs.sort = "latest";
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === "string" && normalizedTextKeys.includes(key)) {
      normalizedArgs[key] = asciiLower(value.trim());
    } else {
      normalizedArgs[key] = value;
    }
  }
  const sortedEntries = Object.entries(normalizedArgs).sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey));
  return JSON.stringify([name, sortedEntries]);
}

/**
 * 管理单轮问答中的工具执行、结果缓存、文章版本核对和可引用链接。
 */
export class RoundResults {
  readonly tools: AgentTool[];
  readonly entries = new Map<string, ToolResultEntry>();
  private readonly cache = new Map<string, ToolResultEntry>();
  private readonly versions = new Map<string, { id: number; version: number }>();
  private raw: unknown;
  private reused = false;
  private fault?: ChatError;

  constructor(
    posts: PostTools,
    private reference: Reference,
    private signal: AbortSignal,
    private metrics: ChatMetrics,
    private emit: (event: ChatEvent) => void,
  ) {
    const bind = <T>(tool: ToolDefinition<T, Result>): AgentTool => ({
      name: tool.name,
      label: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
      constrainedSampling: false,
      execute: async () => {
        // Pi 可能会转换参数类型，公开工具必须校验模型最初提交的参数。
        const result = this.execute(tool.name, this.raw as ToolArguments, (args) =>
          tool.execute(args as T, createToolRuntime(signal)));
        const isFailure = "code" in result;
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
          isError: isFailure,
          details: isFailure ? result : result.resultId,
        };
      },
    });
    this.tools = [
      bind(posts.listPosts),
      bind(posts.listTags),
      bind(posts.searchPostsByTag),
      bind(posts.searchPosts),
      bind(posts.readPost),
    ];
  }

  private execute(
    name: ToolName,
    input: ToolArguments,
    run: (args: ToolArguments) => Result | ToolFailure,
  ): Result | ToolFailure {
    if (this.signal.aborted || input === null || typeof input !== "object" || Array.isArray(input)) return invalid;
    const args = { ...input };
    if (name === "read_post" && typeof args.slug === "string" && args.version === undefined) {
      const knownVersion = this.versions.get(args.slug.trim().toLowerCase());
      if (knownVersion) args.version = knownVersion.version;
    }

    const key = createCacheKey(name, args);
    const cached = this.cache.get(key);
    if (cached) {
      this.reused = true;
      return cached.visible;
    }

    const result = run(args);
    if ("code" in result) {
      if (result.code === "NOT_FOUND" && this.versions.has(String(args.slug))) {
        this.fault = new ChatError("STALE_VERSION");
      }
      return result;
    }

    const checkedPosts = "items" in result ? result.items : [result];
    for (const post of checkedPosts) {
      if (!("version" in post)) continue;
      const current = this.reference(post.slug);
      const known = this.versions.get(post.slug);
      const isMissing = current === null;
      const hasVersionChanged = current !== null && current.version !== post.version;
      const hasKnownRecordChanged = known !== undefined && current !== null &&
        (current.id !== known.id || current.version !== known.version);
      if (isMissing || hasVersionChanged || hasKnownRecordChanged) {
        this.fault = new ChatError("STALE_VERSION");
        return { code: "STALE_VERSION", message: "文章已变更。", retryable: true };
      }
      this.versions.set(post.slug, current);
    }

    const entry: ToolResultEntry = { visible: result, sent: false };
    this.entries.set(result.resultId, entry);
    this.cache.set(key, entry);
    if ("text" in result) {
      this.cache.set(createCacheKey(name, { ...args, version: result.version }), entry);
    }
    return result;
  }

  private resolveToolResult(details: unknown): Result | ToolFailure {
    if (typeof details === "string") return this.entries.get(details)?.visible ?? invalid;
    if (details !== null && typeof details === "object" && "code" in details && details.code) {
      return details as ToolFailure;
    }
    return invalid;
  }

  /**
   * 处理工具开始和结束事件，统计调用次数并拦截预算超限或失效来源。
   * 在结束事件中写入面向模型的结果或错误信息。
   * @param event Pi Agent 发出的事件，只处理工具执行事件。
   * @throws {ChatError} 超过工具预算、文章版本失效、临时失败或重复参数错误时抛出。
   */
  onEvent(event: AgentEvent) {
    if (event.type === "tool_execution_start") {
      if (this.metrics.tools.length >= maxToolCalls) throw new ChatError("BUDGET_EXCEEDED");
      this.raw = event.args;
      this.reused = false;
    }
    if (event.type !== "tool_execution_end") return;

    const matchedTool = this.tools.find((tool) => tool.name === event.toolName);
    const name = matchedTool?.name as ToolName | undefined;
    const result = this.resolveToolResult(event.result.details);
    const stat = { name: name ?? "unknown" as const, cached: this.reused };

    if ("code" in result) {
      event.result.content = [{ type: "text", text: JSON.stringify(result) }];
      this.metrics.tools.push({ ...stat, code: result.code, count: null });
      if (name) this.emit({ type: "tool", name, status: "error" });
      if (this.fault) throw this.fault;
      if (result.code === "TEMPORARY_FAILURE" || result.code === "STALE_VERSION") {
        throw new ChatError(result.code);
      }
      if (result.code === "INVALID_ARGUMENT") {
        const invalidCount = this.metrics.tools.filter((item) => item.code === result.code).length;
        if (invalidCount > 1) throw new ChatError("INVALID_ARGUMENT");
      }
      return;
    }

    const count = "items" in result ? result.items.length : 1;
    this.metrics.tools.push({ ...stat, count });
    if (name) this.emit({ type: "tool", name, status: "ok", count });
  }

  /**
   * 核对本轮读取过的全部文章版本。
   * @throws {ChatError} 任一文章被删除或版本变化时抛出 STALE_VERSION。
   */
  checkSources() {
    for (const [slug, seen] of this.versions) {
      const current = this.reference(slug);
      if (!current || current.id !== seen.id || current.version !== seen.version) {
        throw new ChatError("STALE_VERSION");
      }
    }
  }

  /**
   * 从已发送给模型的工具结果中收集正文书名号提到的唯一文章链接。
   * 同一标题对应多个不同网址时不生成链接，避免错误指向。
   * @param text 最终回答正文。
   * @returns 标题和网址均确定的站内文章链接列表。
   */
  links(text: string): ChatLink[] {
    const urlsByTitle = new Map<string, string | null>();
    for (const { visible, sent } of this.entries.values()) {
      if (!sent) continue;
      const candidates = "items" in visible ? visible.items : [visible];
      for (const post of candidates) {
        if (!("title" in post) || !text.includes(`《${post.title}》`)) continue;
        const existingUrl = urlsByTitle.get(post.title);
        const nextUrl = existingUrl === undefined || existingUrl === post.url ? post.url : null;
        urlsByTitle.set(post.title, nextUrl);
      }
    }
    const links: ChatLink[] = [];
    for (const [title, url] of urlsByTitle) {
      if (url !== null) links.push({ title, url });
    }
    return links;
  }
}
