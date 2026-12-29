import { AppError } from "../../common/common";
import type { PublicPostItem } from "../../common/posts";
import { formatBeijingDateTime } from "../../utils/site-time";
import {
  assertInteger,
  assertText,
  codePointLength,
  sliceCodePoints,
} from "../../utils/text";
import type { PostQueryService } from "../posts/query";
import type {
  AgentPostItem,
  ListPostsTool,
  ListTagsTool,
  ReadPostTool,
  SearchPostsByTagTool,
  SearchPostsInput,
  SearchPostsTool,
  ToolFailure,
  ToolRuntime,
} from "./contracts";

const pageProperties = {
  page: { type: "integer", minimum: 1, maximum: 100, default: 1 },
  pageSize: { type: "integer", minimum: 1, maximum: 10, default: 5 },
};

function objectInput(input: unknown, allowed: string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("INVALID_ARGUMENT", "工具参数必须是对象。", 400);
  }
  const object = input as Record<string, unknown>;
  if (Object.values(object).includes(null)) throw new AppError("INVALID_ARGUMENT", "工具参数不能为 null。", 400);
  const unknown = Object.keys(object).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new AppError("INVALID_ARGUMENT", `未知参数字段：${unknown.join(", ")}。`, 400);
  }
  return object;
}

function pagination(input: Record<string, unknown>): { page: number; pageSize: number } {
  return {
    page: assertInteger(input.page ?? 1, "page", 1, 100),
    pageSize: assertInteger(input.pageSize ?? 5, "pageSize", 1, 10),
  };
}

function optionalText(input: unknown, field: string): string | undefined {
  return input === undefined ? undefined : assertText(input, field, 64);
}

function agentItem(post: PublicPostItem): AgentPostItem {
  return {
    slug: post.slug,
    title: post.title,
    url: post.url,
    date: formatBeijingDateTime(post.date),
    lastMod: post.lastMod === null ? null : formatBeijingDateTime(post.lastMod),
    summary: post.summary,
    tags: post.tags,
    version: post.version,
  };
}

function failure(error: unknown): ToolFailure {
  if (error instanceof AppError) {
    if (error.status === 400) {
      return { code: "INVALID_ARGUMENT", message: error.message, retryable: false };
    }
    if (error.code === "NOT_FOUND") {
      return { code: "NOT_FOUND", message: error.message, retryable: false };
    }
    if (error.code === "STALE_VERSION") {
      return { code: "STALE_VERSION", message: error.message, retryable: true };
    }
  }
  return { code: "TEMPORARY_FAILURE", message: "文章读取暂时失败。", retryable: true };
}

function guard<Result>(runtime: ToolRuntime, operation: (resultId: string) => Result): Result | ToolFailure {
  try {
    if (runtime.signal?.aborted) {
      return { code: "TEMPORARY_FAILURE", message: "文章读取已取消。", retryable: true };
    }
    const result = operation(runtime.issueResultId());
    if (runtime.signal?.aborted) {
      return { code: "TEMPORARY_FAILURE", message: "文章读取已取消。", retryable: true };
    }
    return result;
  } catch (error) {
    return failure(error);
  }
}

export class PostTools {
  readonly listPosts: ListPostsTool;
  readonly listTags: ListTagsTool;
  readonly searchPostsByTag: SearchPostsByTagTool;
  readonly searchPosts: SearchPostsTool;
  readonly readPost: ReadPostTool;

  constructor(private readonly posts: PostQueryService) {
    this.listPosts = {
      name: "list_posts",
      description: "列出公开文章；问最新用 latest，问首页顺序用 home。",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ...pageProperties,
          sort: { type: "string", enum: ["latest", "home"], default: "latest" },
        },
      },
      execute: (input, runtime) =>
        guard(runtime, (resultId) => {
          const object = objectInput(input, ["page", "pageSize", "sort"]);
          const sort = object.sort ?? "latest";
          if (sort !== "latest" && sort !== "home") {
            throw new AppError("INVALID_ARGUMENT", "sort 只能是 latest 或 home。", 400);
          }
          const page = pagination(object);
          const result = this.posts.listPosts({ ...page, sort });
          return { resultId, ...result, items: result.items.map(agentItem) };
        }),
    };

    this.listTags = {
      name: "list_tags",
      description: "枚举或按名称、slug 子串查找至少有一篇公开文章的标签。",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: { ...pageProperties, keyword: { type: "string", minLength: 1, maxLength: 64 } },
      },
      execute: (input, runtime) =>
        guard(runtime, (resultId) => {
          const object = objectInput(input, ["page", "pageSize", "keyword"]);
          const result = this.posts.listTaxonomies("tags", {
            ...pagination(object),
            keyword: optionalText(object.keyword, "keyword"),
          });
          return { resultId, ...result };
        }),
    };

    this.searchPostsByTag = {
      name: "search_posts_by_tag",
      description: "通过关联表按一个完整标签名或 slug 精确筛选公开文章，按最新排序。",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["tag"],
        properties: { ...pageProperties, tag: { type: "string", minLength: 1, maxLength: 64 } },
      },
      execute: (input, runtime) =>
        guard(runtime, (resultId) => {
          const object = objectInput(input, ["page", "pageSize", "tag"]);
          const result = this.posts.listPosts({
            ...pagination(object),
            sort: "latest",
            tag: assertText(object.tag, "tag", 64),
          });
          return { resultId, ...result, items: result.items.map(agentItem) };
        }),
    };

    this.searchPosts = {
      name: "search_posts",
      description: "按连续子串检索公开文章标题、摘要或正文；tag 条件与关键词取交集。",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          ...pageProperties,
          query: { type: "string", minLength: 1, maxLength: 64 },
          scope: { type: "string", enum: ["all", "title", "summary", "content"], default: "all" },
          tag: { type: "string", minLength: 1, maxLength: 64 },
        },
      },
      execute: (input, runtime) =>
        guard(runtime, (resultId) => {
          const object = objectInput(input, ["page", "pageSize", "query", "scope", "tag"]);
          const scope = object.scope ?? "all";
          if (typeof scope !== "string" || !["all", "title", "summary", "content"].includes(scope)) {
            throw new AppError("INVALID_ARGUMENT", "scope 参数无效。", 400);
          }
          const result = this.posts.searchPosts({
            ...pagination(object),
            query: assertText(object.query, "query", 64),
            scope: scope as NonNullable<SearchPostsInput["scope"]>,
            tag: optionalText(object.tag, "tag"),
          });
          return { resultId, ...result, items: result.items.map((post) => ({
            ...agentItem(post),
            matchedFields: post.matchedFields,
            snippet: post.snippet,
            matchOffset: post.matchOffset,
          })) };
        }),
    };

    this.readPost = {
      name: "read_post",
      description: "读取公开文章的标题 title 和正文片段 text。按 Unicode 码点偏移续读时携带上一段版本。",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["slug"],
        properties: {
          slug: { type: "string", minLength: 1, maxLength: 128 },
          offset: { type: "integer", minimum: 0, default: 0 },
          limit: { type: "integer", minimum: 1, maximum: 4000, default: 2000 },
          version: { type: "integer", minimum: 1 },
        },
      },
      execute: (input, runtime) =>
        guard(runtime, (resultId) => {
          const object = objectInput(input, ["slug", "offset", "limit", "version"]);
          const offset = assertInteger(object.offset ?? 0, "offset", 0, Number.MAX_SAFE_INTEGER);
          const limit = assertInteger(object.limit ?? 2000, "limit", 1, 4000);
          const version = object.version === undefined
            ? undefined
            : assertInteger(object.version, "version", 1, Number.MAX_SAFE_INTEGER);
          const post = this.posts.readPostText(assertText(object.slug, "slug", 128), version);
          const totalChars = codePointLength(post.contentText);
          if (offset > totalChars) {
            throw new AppError("INVALID_ARGUMENT", "offset 超出正文长度。", 400);
          }
          const text = sliceCodePoints(post.contentText, offset, limit);
          const consumed = offset + codePointLength(text);
          return {
            resultId,
            slug: post.slug,
            title: post.title,
            url: post.url,
            version: post.version,
            offset,
            text,
            totalChars,
            nextOffset: consumed < totalChars ? consumed : null,
          };
        }),
    };
  }
}
