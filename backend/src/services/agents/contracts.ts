import type {
  MatchedField,
  PublicPostItem,
  PublicTaxonomy,
  TaxonomyListItem,
} from "../../common/posts";

export type ToolName =
  | "list_posts"
  | "list_tags"
  | "search_posts_by_tag"
  | "search_posts"
  | "read_post";

export type AgentPostItem = Pick<
  PublicPostItem,
  "slug" | "title" | "url" | "date" | "lastMod" | "summary" | "version"
> & { tags: PublicTaxonomy[] };

export interface AgentPostSearchItem extends AgentPostItem {
  matchedFields: MatchedField[];
  snippet: string;
  matchOffset: number | null;
}

export interface ToolPage<Item> {
  resultId: string;
  items: Item[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface ReadPostResult {
  resultId: string;
  slug: string;
  title: string;
  url: string;
  version: number;
  offset: number;
  text: string;
  totalChars: number;
  nextOffset: number | null;
}

export interface ToolFailure {
  code: "INVALID_ARGUMENT" | "NOT_FOUND" | "STALE_VERSION" | "TEMPORARY_FAILURE";
  message: string;
  retryable: boolean;
}

export interface ToolRuntime {
  signal?: AbortSignal;
  issueResultId: () => string;
}

export interface ToolDefinition<Input, Result> {
  name: ToolName;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (input: Input, runtime: ToolRuntime) => Result | ToolFailure;
}

export interface ListPostsInput {
  page?: number;
  pageSize?: number;
  sort?: "latest" | "home";
}

export interface ListTagsInput {
  page?: number;
  pageSize?: number;
  keyword?: string;
}

export interface SearchPostsByTagInput {
  page?: number;
  pageSize?: number;
  tag: string;
}

export interface SearchPostsInput {
  page?: number;
  pageSize?: number;
  query: string;
  scope?: "all" | "title" | "summary" | "content";
  tag?: string;
}

export interface ReadPostInput {
  slug: string;
  offset?: number;
  limit?: number;
  version?: number;
}

export type ListPostsTool = ToolDefinition<ListPostsInput, ToolPage<AgentPostItem>>;
export type ListTagsTool = ToolDefinition<ListTagsInput, ToolPage<TaxonomyListItem>>;
export type SearchPostsByTagTool = ToolDefinition<SearchPostsByTagInput, ToolPage<AgentPostItem>>;
export type SearchPostsTool = ToolDefinition<SearchPostsInput, ToolPage<AgentPostSearchItem>>;
export type ReadPostTool = ToolDefinition<ReadPostInput, ReadPostResult>;

export function createToolRuntime(signal?: AbortSignal): ToolRuntime {
  return {
    signal,
    issueResultId: () => crypto.randomUUID(),
  };
}
