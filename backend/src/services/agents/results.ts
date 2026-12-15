import type { AgentEvent, AgentTool } from "@earendil-works/pi-agent-core";
import { ChatError, type ChatEvent, type ChatLink, type ChatMetrics, type ToolName } from "../../common/chat";
import type { TaxonomyListItem } from "../../common/posts";
import { asciiLower } from "../../utils/text";
import { createToolRuntime, type AgentPostItem, type ReadPostResult, type ToolDefinition, type ToolFailure, type ToolPage } from "./contracts";
import type { PostTools } from "./posts";

export type Result = ToolPage<AgentPostItem | TaxonomyListItem> | ReadPostResult;
export type Reference = (slug: string) => { id: number; version: number } | null;
type Args = Record<string, unknown>;
interface Entry {
  visible: Result;
  sent: boolean;
}
const invalid: ToolFailure = { code: "INVALID_ARGUMENT", message: "请按工具定义修正参数一次。", retryable: false };

function cacheKey(name: ToolName, args: Args) {
  const params: Args = name === "read_post" ? { offset: 0, limit: 2000 } : { page: 1, pageSize: 5 };
  if (name === "search_posts") params.scope = "all";
  if (name === "list_posts") params.sort = "latest";
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === "string" && ["tag", "query", "keyword", "slug"].includes(key)) params[key] = asciiLower(value.trim());
    else params[key] = value;
  }
  return JSON.stringify([name, Object.entries(params).sort(([a], [b]) => a.localeCompare(b))]);
}

export class RoundResults {
  readonly tools: AgentTool[];
  readonly entries = new Map<string, Entry>();
  private readonly cache = new Map<string, Entry>();
  private readonly versions = new Map<string, { id: number; version: number }>();
  private raw: unknown;
  private reused = false;
  private fault?: ChatError;

  constructor(posts: PostTools, private reference: Reference, private signal: AbortSignal,
    private metrics: ChatMetrics, private emit: (event: ChatEvent) => void) {
    const bind = <T>(tool: ToolDefinition<T, Result>): AgentTool => ({
      name: tool.name, label: tool.name, description: tool.description, parameters: tool.inputSchema,
      constrainedSampling: false,
      execute: async () => {
        // Pi may coerce input types. The public tools always validate the original arguments.
        const result = this.execute(tool.name, this.raw as Args, (args) =>
          tool.execute(args as T, createToolRuntime(signal)));
        return { content: [{ type: "text", text: JSON.stringify(result) }],
          isError: "code" in result, details: "code" in result ? result : result.resultId };
      },
    });
    this.tools = [bind(posts.listPosts), bind(posts.listTags), bind(posts.searchPostsByTag), bind(posts.searchPosts), bind(posts.readPost)];
  }

  private execute(name: ToolName, input: Args, run: (args: Args) => Result | ToolFailure): Result | ToolFailure {
    if (this.signal.aborted || !input || typeof input !== "object" || Array.isArray(input)) return invalid;
    const args = { ...input };
    if (name === "read_post" && typeof args.slug === "string" && args.version === undefined) {
      const previous = this.versions.get(args.slug.trim().toLowerCase());
      if (previous) args.version = previous.version;
    }
    const key = cacheKey(name, args);
    const previous = this.cache.get(key);
    if (previous) {
      this.reused = true;
      return previous.visible;
    }
    const result = run(args);
    if ("code" in result) {
      if (result.code === "NOT_FOUND" && this.versions.has(String(args.slug))) this.fault = new ChatError("STALE_VERSION");
      return result;
    }
    for (const post of "items" in result ? result.items : [result]) {
      if (!("version" in post)) continue;
      const live = this.reference(post.slug), seen = this.versions.get(post.slug);
      if (!live || live.version !== post.version || (seen && (live.id !== seen.id || live.version !== seen.version))) {
        this.fault = new ChatError("STALE_VERSION");
        return { code: "STALE_VERSION", message: "文章已变更。", retryable: true };
      }
      this.versions.set(post.slug, live);
    }
    const entry: Entry = { visible: result, sent: false };
    this.entries.set(result.resultId, entry);
    this.cache.set(key, entry);
    if ("text" in result) this.cache.set(cacheKey(name, { ...args, version: result.version }), entry);
    return result;
  }

  onEvent(event: AgentEvent) {
    if (event.type === "tool_execution_start") {
      if (this.metrics.tools.length >= 8) throw new ChatError("BUDGET_EXCEEDED");
      this.raw = event.args;
      this.reused = false;
    }
    if (event.type !== "tool_execution_end") return;
    const name = this.tools.find(t => t.name === event.toolName)?.name as ToolName | undefined;
    const details = event.result.details;
    const result: Result | ToolFailure = typeof details === "string" ? this.entries.get(details)?.visible ?? invalid
      : details?.code ? details : invalid;
    const stat = { name: name ?? "unknown" as const, cached: this.reused };
    if ("code" in result) {
      event.result.content = [{ type: "text", text: JSON.stringify(result) }];
      this.metrics.tools.push({ ...stat, code: result.code, count: null });
      if (name) this.emit({ type: "tool", name, status: "error" });
      if (this.fault) throw this.fault;
      if (result.code === "TEMPORARY_FAILURE" || result.code === "STALE_VERSION") throw new ChatError(result.code);
      if (result.code === "INVALID_ARGUMENT" && this.metrics.tools.filter(t => t.code === result.code).length > 1) {
        throw new ChatError("INVALID_ARGUMENT");
      }
    } else {
      const count = "items" in result ? result.items.length : 1;
      this.metrics.tools.push({ ...stat, count });
      if (name) this.emit({ type: "tool", name, status: "ok", count });
    }
  }

  // Check availability without requiring the model to reproduce IDs or quotations.
  finish(text: string): ChatLink[] {
    for (const [slug, seen] of this.versions) {
      const current = this.reference(slug);
      if (!current || current.id !== seen.id || current.version !== seen.version) throw new ChatError("STALE_VERSION");
    }
    const titles = new Map<string, string | null>();
    for (const { visible, sent } of this.entries.values()) {
      if (!sent) continue;
      for (const post of "items" in visible ? visible.items : [visible]) {
        if (!("title" in post) || !text.includes(`《${post.title}》`)) continue;
        const url = titles.get(post.title);
        titles.set(post.title, url === undefined || url === post.url ? post.url : null);
      }
    }
    return [...titles].flatMap(([title, url]) => url ? [{ title, url }] : []);
  }
}
